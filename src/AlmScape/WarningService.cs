using System.Globalization;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

namespace AlmScape;

/// <summary>One kind of warning in force for a district; <see cref="Until"/> is null until it is called off.</summary>
internal sealed record Warning(string Event, string Severity, DateTimeOffset? From, DateTimeOffset? Until);

/// <summary>
/// Weather warnings of ČHMÚ for the district of the location, when asked for. Czechia only: the district (ORP) comes
/// from the register of ČÚZK, the warnings from the newest CAP file of opendata.chmi.cz.
/// </summary>
internal sealed partial class WarningService(Settings settings)
{
    private const string Alerts = "https://opendata.chmi.cz/meteorology/weather/alerts/cap/";
    private const string Districts = "https://ags.cuzk.cz/arcgis/rest/services/RUIAN/MapServer/14/query";
    public const string Page = "https://vystrahy-cr.chmi.cz/";

    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(15);
    private static readonly TimeSpan Retry = TimeSpan.FromMinutes(5);
    private static readonly HttpClient Http = Client();
    // The name of each district and the code ČHMÚ calls it by.
    private static readonly Lazy<Dictionary<string, string>> Codes = new(() =>
    {
        using var file = typeof(WarningService).Assembly.GetManifestResourceStream("orp.json")!;
        return JsonSerializer.Deserialize<Dictionary<string, string>>(file)!;
    });

    private readonly HashSet<(string District, string Event, string Severity)> _told = [];
    private IReadOnlyList<Warning> _current = [];
    private (double, double, string) _asked;
    private (double, double) _located;
    private string? _district;
    private string _read = "";
    private State _state;
    private DateTime _nextFetch;
    private bool _fetching;

    private enum State { Unknown, Known, Abroad, Failed }

    /// <summary>The district and the warnings that have not been told of yet.</summary>
    public event Action<string, IReadOnlyList<Warning>>? Found;

    public event Action? Changed;

    /// <summary>How things stand, for the settings window.</summary>
    public string Said => !settings.Warnings ? "" : _state switch
    {
        State.Abroad => T("Warnings are only for places in Czechia so far."),
        State.Failed => T("Could not check. See the log."),
        State.Known when _current.Count == 0 => T("No warning now for {0}.", _district!),
        State.Known => $"{_district}: {Describe(_current)}",
        _ => T("Checking…"),
    };

    /// <summary>Called often from the UI thread; fetches only when an answer is due.</summary>
    public async void Tick()
    {
        if (!settings.Warnings)
        {
            // Switched on again, what is in force is told again.
            (_asked, _state, _current) = (default, State.Unknown, []);
            _told.Clear();
            return;
        }
        var asked = (Math.Round(settings.Latitude, 2), Math.Round(settings.Longitude, 2), Texts.Language);
        if (_fetching || (asked == _asked && DateTime.UtcNow < _nextFetch)) return;
        _fetching = true;
        try
        {
            if (asked != _asked) (_state, _current, _read) = (State.Unknown, [], "");
            (_asked, _nextFetch) = (asked, DateTime.UtcNow + Interval);
            await FetchAsync(asked.Item1, asked.Item2, asked.Language);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException
            or XmlException or InvalidOperationException or FormatException)
        {
            _nextFetch = DateTime.UtcNow + Retry;
            _state = State.Failed;
            Log.Write($"warnings: {error.Message}");
        }
        finally
        {
            _fetching = false;
        }
        Changed?.Invoke();
    }

    private async Task FetchAsync(double latitude, double longitude, string language)
    {
        if (_located != (latitude, longitude))
        {
            _district = await DistrictAsync(latitude, longitude);
            _located = (latitude, longitude);
        }
        if (_district is null)
        {
            _state = State.Abroad;
            return;
        }
        var code = Codes.Value.GetValueOrDefault(_district)
            ?? throw new InvalidOperationException($"unknown district {_district}");
        var newest = Newest(await Http.GetStringAsync(Alerts))
            ?? throw new InvalidOperationException("no warnings listed");
        var now = DateTimeOffset.Now;
        // The file is large: fetched only when ČHMÚ has issued another.
        var read = $"{newest.Name} {newest.Time:s}";
        if (read != _read)
        {
            var body = await Http.GetStringAsync(Alerts + newest.Name);
            _current = await Task.Run(() => Read(XDocument.Parse(body), code, language, now));
            _read = read;
            Log.Write($"warnings: {newest.Name}, {_current.Count} in force");
        }
        _current = _current.Where(warning => warning.Until is not { } end || end > now).ToList();
        _state = State.Known;
        // Switched off or moved meanwhile: the answer is of no use.
        if (!settings.Warnings) return;
        var fresh = _current.Where(warning => !_told.Contains((code, warning.Event, warning.Severity))).ToList();
        _told.Clear();
        foreach (var warning in _current) _told.Add((code, warning.Event, warning.Severity));
        if (fresh.Count > 0) Found?.Invoke(_district, fresh);
    }

    /// <summary>The district of a point, or null outside Czechia.</summary>
    private static async Task<string?> DistrictAsync(double latitude, double longitude)
    {
        // Far from the country nothing is sent at all.
        if (latitude is < 48.5 or > 51.1 || longitude is < 12 or > 18.9) return null;
        var point = string.Create(CultureInfo.InvariantCulture, $"{longitude:0.##},{latitude:0.##}");
        var answer = JsonNode.Parse(await Http.GetStringAsync($"{Districts}?geometry={point}"
            + "&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects"
            + "&outFields=nazev&returnGeometry=false&f=json"));
        var found = answer?["features"] as JsonArray ?? throw new InvalidOperationException("no districts answered");
        return found.Count == 0 ? null : (string?)found[0]?["attributes"]?["nazev"];
    }

    /// <summary>The meteorological warnings issued last, by the directory listing: the names do not sort.</summary>
    internal static (string Name, DateTime Time)? Newest(string listing) => Listed().Matches(listing)
        .Select(match => (Name: match.Groups[1].Value,
            Time: DateTime.ParseExact(match.Groups[2].Value, "dd-MMM-yyyy HH:mm", CultureInfo.InvariantCulture)))
        .OrderByDescending(file => file.Time)
        .Select(file => ((string, DateTime)?)file)
        .FirstOrDefault();

    [GeneratedRegex("""href="(alert_cap_50_\d+\.xml)".*?(\d\d-\w{3}-\d{4} \d\d:\d\d)""")]
    private static partial Regex Listed();

    /// <summary>What is in force or announced for the district, the gravest first, one of each kind.</summary>
    internal static IReadOnlyList<Warning> Read(XDocument file, string district, string language, DateTimeOffset now)
    {
        XNamespace cap = "urn:oasis:names:tc:emergency:cap:1.2";
        var alert = file.Root;
        if ((string?)alert?.Element(cap + "status") != "Actual" || (string?)alert.Element(cap + "msgType") == "Cancel")
            return [];
        var spoken = language == "cs" ? "cs" : "en-GB";
        DateTimeOffset? Time(XElement info, string name) =>
            DateTimeOffset.TryParse((string?)info.Element(cap + name), CultureInfo.InvariantCulture, out var time) ? time : null;
        string? Parameter(XElement info, string name) => (string?)info.Elements(cap + "parameter")
            .FirstOrDefault(parameter => (string?)parameter.Element(cap + "valueName") == name)?.Element(cap + "value");

        return alert.Elements(cap + "info")
            .Where(info => (string?)info.Element(cap + "language") == spoken
                // ČHMÚ also lists what it does not warn of, and outlooks of an unknown severity.
                && (string?)info.Element(cap + "severity") is "Moderate" or "Severe" or "Extreme"
                && (string?)info.Element(cap + "certainty") != "Unlikely"
                && (string?)info.Element(cap + "responseType") is not ("None" or "AllClear")
                && Parameter(info, "awareness_level")?.StartsWith("1;", StringComparison.Ordinal) != true
                && info.Elements(cap + "area").Elements(cap + "geocode").Any(geocode =>
                    (string?)geocode.Element(cap + "valueName") == "CISORP" && (string?)geocode.Element(cap + "value") == district))
            .Select(info => new Warning((string?)info.Element(cap + "event") ?? "", (string)info.Element(cap + "severity")!,
                Time(info, "onset"), Time(info, "expires")))
            .Where(warning => warning.Until is not { } end || end > now)
            // One warning is split into parts of its time.
            .GroupBy(warning => (warning.Event, warning.Severity))
            .Select(parts => new Warning(parts.Key.Event, parts.Key.Severity, parts.Min(part => part.From),
                parts.Any(part => part.Until is null) ? null : parts.Max(part => part.Until)))
            .OrderByDescending(warning => warning.Severity switch { "Extreme" => 2, "Severe" => 1, _ => 0 })
            .ThenBy(warning => warning.From)
            .ToList();
    }

    /// <summary>"Strong wind (Fri 20:00 – Sat 13:00), …" in the language of the program.</summary>
    public static string Describe(IReadOnlyList<Warning> warnings)
    {
        var culture = CultureInfo.GetCultureInfo(Texts.Language);
        string At(DateTimeOffset time) => time.LocalDateTime.ToString("ddd H:mm", culture);
        return string.Join(", ", warnings.Select(warning => (warning.From, warning.Until) switch
        {
            ({ } from, { } until) => $"{warning.Event} ({At(from)} – {At(until)})",
            ({ } from, null) => $"{warning.Event} ({At(from)} –)",
            _ => warning.Event,
        }));
    }

    private static HttpClient Client()
    {
        var client = new HttpClient { Timeout = TimeSpan.FromSeconds(30), MaxResponseContentBufferSize = 16 << 20 };
        client.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("AlmScape", AppInfo.Version.Split('+', ' ')[0]));
        return client;
    }
}
