using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml.Linq;

namespace AlmScape;

/// <summary>
/// Warnings of MeteoAlarm, the European weather services together, for places outside Czechia. The location is not
/// sent anywhere: the feeds are per country, and which areas hold the point is worked out here.
/// </summary>
internal static partial class MeteoAlarm
{
    public const string Page = "https://meteoalarm.org/";

    private const string Feeds = "https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-";
    // The outlines of the areas the feeds name by code, and the NUTS codes some countries use instead. Their licence
    // is not given with them, so they are not part of the program but fetched when first needed.
    private const string Documents = "https://gitlab.com/meteoalarm-pm-group/documents/-/raw/master/";
    private const string Outlines = "MeteoAlarm_Geocodes_2026_11_13.json";
    private const string Aliases = "MeteoAlarm_Geocodes-Aliases_2026_11_13.csv";

    internal static string Folder { get; set; } = Path.Combine(Settings.Folder, "meteoalarm");

    // Roughly where each country lies: south, north, west, east. Too wide is harmless, as the areas decide.
    private static readonly (string Feed, double South, double North, double West, double East)[] Countries =
    [
        ("andorra", 42.4, 42.7, 1.4, 1.8), ("austria", 46.3, 49.1, 9.5, 17.2), ("belgium", 49.4, 51.6, 2.5, 6.5),
        ("bosnia-herzegovina", 42.5, 45.3, 15.7, 19.7), ("bulgaria", 41.2, 44.3, 22.3, 28.7),
        ("croatia", 42.3, 46.6, 13.4, 19.5), ("cyprus", 34.5, 35.8, 32.2, 34.7), ("denmark", 54.5, 57.8, 8.0, 15.3),
        ("estonia", 57.5, 59.8, 21.7, 28.3), ("finland", 59.6, 70.2, 19.0, 31.7), ("france", 41.3, 51.2, -5.3, 9.7),
        ("germany", 47.2, 55.1, 5.8, 15.1), ("greece", 34.7, 41.8, 19.3, 29.7), ("hungary", 45.7, 48.6, 16.1, 22.9),
        ("iceland", 63.2, 66.6, -24.6, -13.4), ("ireland", 51.3, 55.5, -10.7, -5.9), ("israel", 29.4, 33.4, 34.2, 35.9),
        ("italy", 35.4, 47.1, 6.6, 18.6), ("latvia", 55.6, 58.1, 20.9, 28.3), ("lithuania", 53.8, 56.5, 20.9, 26.9),
        ("luxembourg", 49.4, 50.2, 5.7, 6.6), ("malta", 35.7, 36.1, 14.1, 14.6), ("moldova", 45.4, 48.5, 26.6, 30.2),
        ("montenegro", 41.8, 43.6, 18.4, 20.4), ("netherlands", 50.7, 53.7, 3.2, 7.3),
        ("republic-of-north-macedonia", 40.8, 42.4, 20.4, 23.1), ("norway", 57.9, 81.0, 4.0, 31.5),
        ("poland", 49.0, 54.9, 14.1, 24.2), ("portugal", 36.9, 42.2, -9.6, -6.1), ("portugal", 32.3, 33.2, -17.3, -16.2),
        ("portugal", 36.9, 39.8, -31.4, -24.9), ("romania", 43.6, 48.3, 20.2, 29.8), ("serbia", 41.8, 46.2, 18.8, 23.1),
        ("slovakia", 47.7, 49.7, 16.8, 22.6), ("slovenia", 45.4, 46.9, 13.3, 16.7), ("spain", 35.1, 43.9, -9.4, 4.4),
        ("spain", 27.6, 29.5, -18.2, -13.3), ("sweden", 55.3, 69.1, 10.9, 24.2), ("switzerland", 45.8, 47.9, 5.9, 10.5),
        ("ukraine", 44.3, 52.4, 22.1, 40.3), ("united-kingdom", 49.1, 61.0, -8.7, 1.8),
    ];

    // These give outlines with each warning; their areas are in no list of codes.
    private static readonly string[] Outlined =
    [
        "andorra", "estonia", "france", "israel", "luxembourg", "norway", "slovenia", "sweden", "switzerland",
        "ukraine", "united-kingdom",
    ];

    /// <summary>The countries whose feeds may speak of a point.</summary>
    internal static IReadOnlyList<string> Candidates(double latitude, double longitude) => Countries
        .Where(country => latitude >= country.South && latitude <= country.North
            && longitude >= country.West && longitude <= country.East)
        .Select(country => country.Feed).Distinct().ToList();

    /// <summary>The codes of the areas that hold a point, or null where no warning can be meant for it.</summary>
    public static async Task<IReadOnlySet<string>?> CodesAsync(HttpClient http, double latitude, double longitude)
    {
        var countries = Candidates(latitude, longitude);
        if (countries.Count == 0) return null;
        var outlines = await FetchOnceAsync(http, Outlines);
        var aliases = await FetchOnceAsync(http, Aliases);
        var codes = await Task.Run(() =>
        {
            try
            {
                using var file = File.OpenRead(outlines);
                using var areas = JsonDocument.Parse(file);
                return Codes(areas.RootElement, File.ReadLines(aliases), latitude, longitude);
            }
            catch (Exception error) when (error is JsonException or KeyNotFoundException)
            {
                // A damaged copy would fail for good: fetched anew next time.
                File.Delete(outlines);
                throw new InvalidOperationException($"{Outlines} could not be read: {error.Message}");
            }
        });
        return codes.Count > 0 || countries.Any(Outlined.Contains) ? codes : null;
    }

    private static async Task<string> FetchOnceAsync(HttpClient http, string name)
    {
        var path = Path.Combine(Folder, name);
        if (File.Exists(path)) return path;
        Directory.CreateDirectory(Folder);
        var part = path + ".part";
        using (var limit = new CancellationTokenSource(TimeSpan.FromMinutes(5)))
        await using (var from = await http.GetStreamAsync(Documents + name, limit.Token))
        await using (var to = File.Create(part))
        {
            await from.CopyToAsync(to, limit.Token);
        }
        File.Move(part, path, overwrite: true);
        Log.Write($"warnings: fetched {name}");
        return path;
    }

    /// <summary>The codes of the areas holding a point: EMMA_ID of the outlines and what the aliases call them.</summary>
    internal static HashSet<string> Codes(JsonElement outlines, IEnumerable<string> aliases, double latitude, double longitude)
    {
        var codes = new HashSet<string>();
        foreach (var area in outlines.GetProperty("features").EnumerateArray())
        {
            var geometry = area.GetProperty("geometry");
            if (geometry.ValueKind != JsonValueKind.Object) continue;
            var shape = geometry.GetProperty("coordinates");
            var parts = geometry.GetProperty("type").GetString() == "MultiPolygon"
                ? shape.EnumerateArray().ToArray()
                : [shape];
            // GeoJSON gives longitude first; rings after the first are holes, which crossing counts leave out.
            if (parts.Any(rings => rings.EnumerateArray().Aggregate(false, (inside, ring) => inside ^ Inside(
                    ring.EnumerateArray().Select(point => (point[1].GetDouble(), point[0].GetDouble())).ToList(),
                    latitude, longitude))))
                codes.Add(area.GetProperty("properties").GetProperty("code").GetString()!);
        }
        var known = aliases.Select(line => line.Split(',')).Where(cells => cells.Length > 1 && codes.Contains(cells[0]))
            .Select(cells => cells[1].Trim()).ToList();
        codes.UnionWith(known);
        return codes;
    }

    private static bool Inside(IReadOnlyList<(double Latitude, double Longitude)> ring, double latitude, double longitude)
    {
        var inside = false;
        for (int i = 0, j = ring.Count - 1; i < ring.Count; j = i++)
        {
            var (a, b) = (ring[i], ring[j]);
            if ((a.Latitude > latitude) != (b.Latitude > latitude)
                && longitude < a.Longitude + (latitude - a.Latitude) / (b.Latitude - a.Latitude) * (b.Longitude - a.Longitude))
                inside = !inside;
        }
        return inside;
    }

    /// <summary>What the feeds of a point's countries warn of there.</summary>
    public static async Task<IReadOnlyList<Warning>> FetchAsync(HttpClient http, IReadOnlySet<string> codes,
        double latitude, double longitude, DateTimeOffset now)
    {
        var entries = new List<Warning>();
        // Czechia has ČHMÚ, and is not among the countries.
        foreach (var country in Candidates(latitude, longitude))
        {
            var body = await http.GetStringAsync(Feeds + country);
            entries.AddRange(await Task.Run(() => Read(XDocument.Parse(body), codes, latitude, longitude, now)));
        }
        return Merge(entries);
    }

    /// <summary>The entries of a feed that are meant for the point, in the language of the program.</summary>
    internal static IReadOnlyList<Warning> Read(XDocument feed, IReadOnlySet<string> codes,
        double latitude, double longitude, DateTimeOffset now)
    {
        XNamespace atom = "http://www.w3.org/2005/Atom", cap = "urn:oasis:names:tc:emergency:cap:1.2";
        DateTimeOffset? Time(XElement entry, string name) =>
            DateTimeOffset.TryParse((string?)entry.Element(cap + name), CultureInfo.InvariantCulture, out var time) ? time : null;
        bool Here(XElement entry) =>
            entry.Elements(cap + "geocode").Any(geocode => geocode.Elements()
                .Any(part => part.Name.LocalName == "value" && codes.Contains(part.Value.Trim())))
            || entry.Elements(cap + "polygon").Any(polygon => Inside(Ring(polygon.Value), latitude, longitude));

        var found = new List<Warning>();
        foreach (var entry in feed.Root?.Elements(atom + "entry") ?? [])
        {
            // The colour and kind stand only in the title: "Orange Wind Warning issued for …".
            var title = Title().Match((string?)entry.Element(atom + "title") ?? "");
            var severity = title.Groups[1].Value switch
            {
                "Yellow" => "Moderate", "Orange" => "Severe", "Red" => "Extreme",
                "" => (string?)entry.Element(cap + "severity"),
                _ => null,   // green: nothing to warn of
            };
            if (severity is not ("Moderate" or "Severe" or "Extreme")
                || (string?)entry.Element(cap + "status") != "Actual"
                || (string?)entry.Element(cap + "message_type") == "Cancel"
                || (string?)entry.Element(cap + "certainty") == "Unlikely") continue;
            var until = Time(entry, "expires");
            if (until is { } end && end <= now || !Here(entry)) continue;
            var name = Kind(title.Groups[2].Value) ?? (string?)entry.Element(cap + "event") ?? "";
            // One kind often stands at two levels at once, which the name alone would not tell apart.
            name = severity switch { "Severe" => T("{0}, orange level", name), "Extreme" => T("{0}, red level", name), _ => name };
            var details = entry.Elements(atom + "link")
                .FirstOrDefault(link => (string?)link.Attribute("type") == "application/cap+xml")?.Attribute("href")?.Value;
            found.Add(new Warning(name, severity, Time(entry, "onset"), until, Time(entry, "sent"), details));
        }
        return found;
    }

    /// <summary>One of each kind, the gravest first.</summary>
    internal static IReadOnlyList<Warning> Merge(IEnumerable<Warning> warnings) => warnings
        .GroupBy(warning => (warning.Event, warning.Severity))
        .Select(parts => new Warning(parts.Key.Event, parts.Key.Severity, parts.Min(part => part.From),
            parts.Any(part => part.Until is null) ? null : parts.Max(part => part.Until), parts.Max(part => part.Issued),
            // Of two countries, no one service may be named.
            parts.Select(part => Country(part.Details)).Distinct().Count() == 1 ? parts.First().Details : null))
        .OrderByDescending(warning => warning.Severity switch { "Extreme" => 2, "Severe" => 1, _ => 0 })
        .ThenBy(warning => warning.From)
        .ToList();

    private const string Anyone = "EUMETNET – MeteoAlarm";
    private static readonly Dictionary<string, string> Services = [];

    /// <summary>
    /// Whom to name for warnings, as MeteoAlarm's terms have it: the service of the one country they are of, as a
    /// warning of it names itself, and MeteoAlarm where they are of more or it cannot be told.
    /// </summary>
    public static async Task<string> ServiceAsync(HttpClient http, IReadOnlyList<Warning> warnings)
    {
        var countries = warnings.Select(warning => Country(warning.Details)).Distinct().ToList();
        if (countries is not [{ } country]) return Anyone;
        if (Services.TryGetValue(country, out var known)) return known;
        try
        {
            var name = Sender(XDocument.Parse(await http.GetStringAsync(warnings[0].Details)));
            return name is null ? Anyone : Services[country] = name;
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or System.Xml.XmlException)
        {
            // The warning is worth more than the name.
            Log.Write($"warnings: {error.Message}");
            return Anyone;
        }
    }

    /// <summary>The name a warning gives its sender, in English where it has more languages.</summary>
    internal static string? Sender(XDocument warning)
    {
        XNamespace cap = "urn:oasis:names:tc:emergency:cap:1.2";
        return warning.Root?.Elements(cap + "info")
            .Where(info => !string.IsNullOrWhiteSpace((string?)info.Element(cap + "senderName")))
            .OrderBy(info => ((string?)info.Element(cap + "language"))?.StartsWith("en", StringComparison.OrdinalIgnoreCase) != true)
            .Select(info => ((string)info.Element(cap + "senderName")!).Trim())
            .FirstOrDefault();
    }

    // Of the address of a warning's document, which only MeteoAlarm's own server is asked for.
    private static string? Country(string? details) =>
        details is not null && details.StartsWith("https://feeds.meteoalarm.org/", StringComparison.Ordinal)
        && details.Split('/') is [.., var country, _] ? country : null;

    // "latitude,longitude latitude,longitude …", as CAP writes an outline.
    private static List<(double, double)> Ring(string text)
    {
        var ring = new List<(double, double)>();
        foreach (var pair in text.Split(' ', StringSplitOptions.RemoveEmptyEntries))
        {
            var cells = pair.Split(',');
            if (cells.Length == 2
                && double.TryParse(cells[0], CultureInfo.InvariantCulture, out var latitude)
                && double.TryParse(cells[1], CultureInfo.InvariantCulture, out var longitude))
                ring.Add((latitude, longitude));
        }
        return ring;
    }

    /// <summary>The kinds MeteoAlarm knows, named in the language of the program; null for any other.</summary>
    private static string? Kind(string kind) => kind switch
    {
        "Wind" => T("Wind"),
        "Snow-ice" => T("Snow and ice"),
        "Thunderstorm" => T("Thunderstorms"),
        "Fog" => T("Fog warning"),
        "High-temperature" => T("Heat"),
        "Low-temperature" => T("Cold"),
        "Coastalevent" => T("Coastal hazard"),
        "Forestfire" => T("Forest fire danger"),
        "Avalanches" => T("Avalanches"),
        "Rain" => T("Rain"),
        "Flooding" => T("Flooding"),
        "Rain-flood" => T("Rain and flooding"),
        _ => null,
    };

    [GeneratedRegex(@"^(Green|Yellow|Orange|Red) (.+?) Warning issued for ")]
    private static partial Regex Title();
}
