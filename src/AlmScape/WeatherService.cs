using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AlmScape;

/// <summary>Current weather from Open-Meteo, or the one chosen in the tray menu, as a message for the renderer.</summary>
internal sealed class WeatherService(Settings settings)
{
    /// <summary>Tray menu choices. Only the live one makes network requests.</summary>
    public static readonly (string Id, string Name)[] Modes =
    [
        ("live", "Live (Open-Meteo)"), ("clear", "Clear"), ("cloudy", "Cloudy"), ("overcast", "Overcast"),
        ("fog", "Fog"), ("rain", "Rain"), ("snow", "Snow"), ("storm", "Thunderstorm"),
    ];

    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(30);
    private static readonly TimeSpan Retry = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan TooOld = TimeSpan.FromHours(3);
    private static readonly string CachePath = Path.Combine(Settings.Folder, "weather.json");
    private static readonly HttpClient Http = CreateClient();

    private DateTime _nextFetch = DateTime.MinValue;
    private Report? _report = LoadCache();
    private bool _fetching;

    private sealed record Report(string Query, DateTime FetchedUtc, string Current);

    public event Action? Changed;

    /// <summary>About 10 km: enough for the weather, not enough to point at a home.</summary>
    private string Query => string.Create(CultureInfo.InvariantCulture,
        $"latitude={Math.Round(settings.Latitude, 1)}&longitude={Math.Round(settings.Longitude, 1)}");

    public string Message
    {
        get
        {
            var message = new JsonObject { ["mode"] = settings.Weather };
            if (settings.Weather == "live" && _report is { } report && report.Query == Query
                && DateTime.UtcNow - report.FetchedUtc < TooOld)
                message["current"] = JsonNode.Parse(report.Current);
            return message.ToJsonString();
        }
    }

    /// <summary>Asks for the new place at the next tick.</summary>
    public void LocationChanged() => _nextFetch = DateTime.MinValue;

    /// <summary>Called often from the UI thread; fetches only when a report is due.</summary>
    public async void Tick()
    {
        if (settings.Weather != "live" || _fetching) return;
        var now = DateTime.UtcNow;
        if (now < _nextFetch) return;
        // A fresh enough report from the last run saves a request.
        if (_report is { } cached && cached.Query == Query && now - cached.FetchedUtc < Interval
            && _nextFetch == DateTime.MinValue)
        {
            _nextFetch = cached.FetchedUtc + Interval;
            return;
        }

        _fetching = true;
        try
        {
            var query = Query;
            var body = await Http.GetStringAsync($"https://api.open-meteo.com/v1/forecast?{query}"
                + "&current=weather_code,cloud_cover,visibility,wind_speed_10m,wind_direction_10m,snow_depth");
            var current = JsonNode.Parse(body)?["current"] ?? throw new JsonException("no current weather");
            _report = new Report(query, DateTime.UtcNow, current.ToJsonString());
            // The location may have changed while waiting for the answer.
            _nextFetch = query == Query ? DateTime.UtcNow + Interval : DateTime.MinValue;
            Log.Write($"weather: code {current["weather_code"]}, clouds {current["cloud_cover"]} %");
            SaveCache(_report);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException
            or InvalidOperationException)
        {
            _nextFetch = DateTime.UtcNow + Retry;
            Log.Write($"weather: {error.Message}");
        }
        finally
        {
            _fetching = false;
        }
        // Also after a failure, so that an outdated report is dropped.
        Changed?.Invoke();
    }

    private static HttpClient CreateClient()
    {
        var client = new HttpClient { Timeout = TimeSpan.FromSeconds(20) };
        client.DefaultRequestHeaders.UserAgent.ParseAdd($"AlmScape/{AppInfo.Version}");
        return client;
    }

    private static Report? LoadCache()
    {
        try
        {
            if (!File.Exists(CachePath)) return null;
            var report = JsonSerializer.Deserialize<Report>(File.ReadAllText(CachePath));
            if (report?.Current is null) return null;
            JsonNode.Parse(report.Current);
            return report;
        }
        catch (Exception error) when (error is IOException or JsonException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    private static void SaveCache(Report report)
    {
        try
        {
            File.WriteAllText(CachePath, JsonSerializer.Serialize(report));
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            Log.Write($"weather cache: {error.Message}");
        }
    }
}
