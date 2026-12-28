using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AlmScape;

/// <summary>Weather from Open-Meteo, or the one chosen in the tray menu, and the forecast, as messages for the renderer.</summary>
internal sealed class WeatherService(Settings settings)
{
    /// <summary>Tray menu choices. Without the forecast card, only the live one makes network requests.</summary>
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

    // When to ask next, and for which place that holds.
    private DateTime _nextFetch = DateTime.MinValue;
    private string? _nextFor;
    private Report? _report = LoadCache();
    private bool _fetching;

    private sealed record Report(string Query, DateTime FetchedUtc, string Current, string? Forecast = null);

    /// <summary>There is a recent report for the place.</summary>
    public bool HasReport => _report is { } report && report.Query == Query && Age(report) < TooOld;

    // Without the sign, so that a report from a wrongly set clock does not stay for ever.
    private static TimeSpan Age(Report report) => (DateTime.UtcNow - report.FetchedUtc).Duration();

    /// <summary>About 10 km: enough for the weather, not enough to point at a home.</summary>
    private string Query => string.Create(CultureInfo.InvariantCulture,
        $"latitude={Math.Round(settings.Latitude, 1)}&longitude={Math.Round(settings.Longitude, 1)}");

    private bool Wanted => settings.Weather == "live" || settings.ForecastCard != "off";

    /// <summary>The body of the last answer, for the forecast card; null without a recent one.</summary>
    public string? Forecast => HasReport ? _report!.Forecast : null;

    public string Message
    {
        get
        {
            var message = new JsonObject { ["mode"] = settings.Weather };
            if (settings.Weather == "live" && HasReport) message["current"] = JsonNode.Parse(_report!.Current);
            return message.ToJsonString();
        }
    }

    /// <summary>Called often from the UI thread; fetches only when a report is due.</summary>
    public async void Tick()
    {
        if (!Wanted || _fetching) return;
        var query = Query;
        if (query != _nextFor)
        {
            _nextFor = query;
            // A fresh enough report from the last run saves a request.
            _nextFetch = _report is { } cached && cached.Query == query && Age(cached) < Interval
                // One cached by an earlier version has no forecast.
                && cached.Forecast is not null
                ? cached.FetchedUtc + Interval
                : DateTime.MinValue;
        }
        if (DateTime.UtcNow < _nextFetch) return;

        _fetching = true;
        try
        {
            var body = await Http.GetStringAsync($"https://api.open-meteo.com/v1/forecast?{query}"
                + "&current=weather_code,cloud_cover,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m"
                + ",rain,showers,snowfall,snow_depth,temperature_2m,apparent_temperature,relative_humidity_2m,is_day"
                + "&hourly=temperature_2m,weather_code,precipitation_probability,is_day&forecast_hours=13"
                + "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max"
                + "&forecast_days=4&timezone=auto");
            var current = JsonNode.Parse(body)?["current"] ?? throw new JsonException("no current weather");
            _report = new Report(query, DateTime.UtcNow, current.ToJsonString(), body);
            _nextFetch = DateTime.UtcNow + Interval;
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
