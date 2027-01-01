using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

namespace AlmScape;

/// <summary>
/// One kind of warning in force for a district; <see cref="Until"/> is null until it is called off. MeteoAlarm's terms
/// also want the time of issue and the service named, which <see cref="Details"/>, the warning itself, says.
/// </summary>
internal sealed record Warning(string Event, string Severity, DateTimeOffset? From, DateTimeOffset? Until,
    DateTimeOffset? Issued = null, string? Details = null);

/// <summary>
/// Weather warnings for the location, when asked for. In Czechia those of ČHMÚ: the district (ORP) comes from the
/// register of ČÚZK, the warnings from the newest CAP file of opendata.chmi.cz. Elsewhere those of <see cref="MeteoAlarm"/>.
/// </summary>
internal sealed partial class WarningService(Settings settings)
{
    private const string Alerts = "https://opendata.chmi.cz/meteorology/weather/alerts/cap/";
    private const string Districts = "https://ags.cuzk.cz/arcgis/rest/services/RUIAN/MapServer/14/query";
    public const string Page = "https://vystrahy-cr.chmi.cz/";

    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(15);
    // MeteoAlarm's terms: a warning reaches the user within ten minutes, five on average.
    private static readonly TimeSpan AbroadInterval = TimeSpan.FromMinutes(8);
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
    private (double, double, string, string, string) _asked;   // also the source and its key
    private readonly Dictionary<string, JsonNode> _alerts = [];   // of OpenWeatherMap, by their number
    private (double, double) _located;
    private string? _district;
    private IReadOnlySet<string>? _codes;   // of the areas of MeteoAlarm holding the location
    private string _read = "";
    private string? _source;   // of MeteoAlarm's warnings: who issued them and when
    private State _state;
    private DateTime _nextFetch;
    private bool _fetching;

    private enum State { Unknown, Known, Uncovered, Failed, NoKey, Refused }

    /// <summary>Whose warnings, the place and those not told of yet, and the page that says more.</summary>
    public event Action<string, string, IReadOnlyList<Warning>, string>? Found;

    public event Action? Changed;

    /// <summary>How things stand, for the settings window.</summary>
    public string Said => !settings.Warnings ? "" : _state switch
    {
        State.Uncovered => T("Warnings are only for places in Europe."),
        State.Failed => T("Could not check. See the log."),
        State.NoKey => T("Enter your OpenWeatherMap key."),
        State.Refused => T("OpenWeatherMap refused the key. It needs the One Call API subscription."),
        State.Known when _current.Count == 0 => T("No warning now for {0}.", Place),
        State.Known => $"{Place}: {Describe(_current)}" + (_source is null ? "" : $" — {_source}"),
        _ => T("Checking…"),
    };

    private string Place => _district
        ?? (settings.PlaceName.Length > 0 ? settings.PlaceName
            : string.Create(CultureInfo.CurrentCulture, $"{settings.Latitude:0.##}, {settings.Longitude:0.##}"));

    /// <summary>What the card shows: those not over yet, their times and the source already in words.</summary>
    public JsonObject? OnCard(DateTimeOffset now)
    {
        if (!settings.Warnings) return null;
        var held = _current.Where(warning => warning.Until is not { } end || end > now).ToList();
        if (held.Count == 0) return null;
        return new JsonObject
        {
            ["source"] = _source ?? (_district is null ? "" : "ČHMÚ"),
            ["list"] = new JsonArray(held.Select(warning => (JsonNode)new JsonObject
            {
                ["event"] = warning.Event,
                ["severity"] = warning.Severity,
                ["when"] = Span(warning),
            }).ToArray()),
        };
    }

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
        var asked = (Math.Round(settings.Latitude, 2), Math.Round(settings.Longitude, 2), Texts.Language,
            settings.WarningSource, settings.OpenWeatherMapKey);
        if (_fetching || (asked == _asked && DateTime.UtcNow < _nextFetch)) return;
        _fetching = true;
        try
        {
            if (asked != _asked) (_state, _current, _read) = (State.Unknown, [], "");
            (_asked, _nextFetch) = (asked, DateTime.UtcNow + Interval);
            if (asked.WarningSource == "openweathermap") await OpenWeatherAsync(asked.Item1, asked.Item2);
            else await FetchAsync(asked.Item1, asked.Item2, asked.Language);
        }
        catch (HttpRequestException error) when (error.StatusCode == HttpStatusCode.Unauthorized)
        {
            _state = State.Refused;
            Log.Write($"warnings: {error.Message}");
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException
            or XmlException or InvalidOperationException or FormatException or IOException
            or UnauthorizedAccessException)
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
            _codes = _district is null ? await MeteoAlarm.CodesAsync(Http, latitude, longitude) : null;
            _source = null;
            _located = (latitude, longitude);
        }
        var now = DateTimeOffset.Now;
        if (_district is not null)
        {
            await CzechAsync(_district, language, now);
            Tell("ČHMÚ", _district, Page);
        }
        else if (_codes is not null)
        {
            _nextFetch = DateTime.UtcNow + AbroadInterval;
            _current = await MeteoAlarm.FetchAsync(Http, _codes, latitude, longitude, now);
            Log.Write($"warnings: MeteoAlarm, {_current.Count} in force");
            _source = _current.Count == 0 ? null : T("{0}, issued {1}, www.meteoalarm.org",
                await MeteoAlarm.ServiceAsync(Http, _current), At(_current.Max(warning => warning.Issued) ?? now));
            // The same areas hold what has been told, wherever in them the location moves.
            Tell(_source ?? "", string.Join(' ', _codes.Order()), MeteoAlarm.Page);
        }
        else
        {
            _state = State.Uncovered;
        }
    }

    private async Task OpenWeatherAsync(double latitude, double longitude)
    {
        // The district of another source no longer names the place, and its text no longer holds.
        (_district, _source, _located) = (null, null, default);
        var key = Secret.Reveal(settings.OpenWeatherMapKey);
        if (key.Length == 0)
        {
            _state = State.NoKey;
            return;
        }
        _nextFetch = DateTime.UtcNow + AbroadInterval;
        var (warnings, senders) = await OpenWeatherAlerts.FetchAsync(Http.GetStringAsync, _alerts,
            latitude, longitude, key, DateTimeOffset.Now);
        _current = warnings;
        Log.Write($"warnings: OpenWeatherMap, {_current.Count} in force");
        _source = _current.Count == 0 ? null
            : senders.Length == 0 ? "OpenWeather" : T("{0}, via OpenWeather", senders);
        Tell(_source ?? "OpenWeather", FormattableString.Invariant($"owm {latitude} {longitude}"), OpenWeatherAlerts.Page);
    }

    private async Task CzechAsync(string district, string language, DateTimeOffset now)
    {
        var code = Codes.Value.GetValueOrDefault(district)
            ?? throw new InvalidOperationException($"unknown district {district}");
        var newest = Newest(await Http.GetStringAsync(Alerts))
            ?? throw new InvalidOperationException("no warnings listed");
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
    }

    private void Tell(string source, string area, string page)
    {
        _state = State.Known;
        // Switched off or moved meanwhile: the answer is of no use.
        if (!settings.Warnings) return;
        var fresh = _current.Where(warning => !_told.Contains((area, warning.Event, warning.Severity))).ToList();
        _told.Clear();
        foreach (var warning in _current) _told.Add((area, warning.Event, warning.Severity));
        if (fresh.Count > 0) Found?.Invoke(source, Place, fresh, page);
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
        return string.Join(", ", warnings.Select(warning =>
            Span(warning) is { Length: > 0 } span ? $"{warning.Event} ({span})" : warning.Event));
    }

    private static string Span(Warning warning) => (warning.From, warning.Until) switch
    {
        ({ } from, { } until) => $"{At(from)} – {At(until)}",
        ({ } from, null) => $"{At(from)} –",
        _ => "",
    };

    private static string At(DateTimeOffset time) =>
        time.LocalDateTime.ToString("ddd H:mm", CultureInfo.GetCultureInfo(Texts.Language));

    private static HttpClient Client()
    {
        var client = new HttpClient { Timeout = TimeSpan.FromSeconds(30), MaxResponseContentBufferSize = 16 << 20 };
        client.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("AlmScape", AppInfo.Version.Split('+', ' ')[0]));
        return client;
    }
}
