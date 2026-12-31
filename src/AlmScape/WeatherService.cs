using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AlmScape;

/// <summary>Weather from the chosen source, or the one chosen in the tray menu, and the forecast, as messages for the renderer.</summary>
internal sealed class WeatherService(Settings settings)
{
    /// <summary>Tray menu choices. Without the forecast card, only the live one makes network requests.</summary>
    public static readonly (string Id, string Name)[] Modes =
    [
        ("live", "Automatic"), ("clear", "Clear"), ("cloudy", "Cloudy"), ("overcast", "Overcast"),
        ("fog", "Fog"), ("rain", "Rain"), ("snow", "Snow"), ("storm", "Thunderstorm"),
    ];

    public static readonly (string Id, string Name)[] Providers =
    [
        ("open-meteo", "Open-Meteo"), ("met-norway", "MET Norway"), ("openweathermap", "OpenWeatherMap (own key)"),
        ("custom", "Own source"),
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

    private sealed record Report(
        string Query, DateTime FetchedUtc, string Provider, string Body, DateTimeOffset? LastModified = null);

    /// <summary>There is a recent report for the place.</summary>
    public bool HasReport => _report is { } report && report.Query == Query && Age(report) < TooOld;

    // Without the sign, so that a report from a wrongly set clock does not stay for ever.
    private static TimeSpan Age(Report report) => (DateTime.UtcNow - report.FetchedUtc).Duration();

    // About 10 km: enough for the weather, not enough to point at a home.
    private string Latitude => Math.Round(settings.Latitude, 1).ToString(CultureInfo.InvariantCulture);
    private string Longitude => Math.Round(settings.Longitude, 1).ToString(CultureInfo.InvariantCulture);

    // With the version: another one may ask for more, which an answer kept from before would not have.
    /// <summary>What a report answers: the source and the place, as this version asks.</summary>
    private string Query
    {
        get
        {
            // An own address can hold a key, so the cache gets only a digest of it.
            var own = settings.Provider == "custom"
                ? Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(settings.CustomAddress)))[..12]
                : "";
            return $"{settings.Provider}{own}|{Latitude}|{Longitude}|{AppInfo.Version}";
        }
    }

    private bool Wanted => settings.Weather == "live" || settings.ForecastCard != "off";

    // Asked for twice a second, and an answer can have hundreds of kilobytes, so what was made of it is kept.
    private (Report? Of, string Json) _forecast = (null, "null");
    private ((Report?, string, int) Of, string Json)? _message;

    /// <summary>The source and its last answer as JSON, for the forecast card; null without a recent one.</summary>
    public string Forecast
    {
        get
        {
            if (!HasReport) return "null";
            if (_forecast.Of != _report)
                _forecast = (_report, new JsonObject { ["provider"] = _report!.Provider, ["body"] = JsonNode.Parse(_report.Body) }.ToJsonString());
            return _forecast.Json;
        }
    }

    public string Message
    {
        get
        {
            var live = settings.Weather == "live" && HasReport ? _report : null;
            // A forecast covers many hours, so the renderer has to read an unchanged one again as they pass.
            var of = (live, settings.Weather, live is null ? 0 : DateTime.UtcNow.Hour);
            if (_message is { } known && known.Of == of) return known.Json;
            var message = new JsonObject { ["mode"] = settings.Weather };
            if (live is not null)
            {
                message["provider"] = live.Provider;
                message["body"] = JsonNode.Parse(live.Body);
                message["hour"] = of.Item3;
            }
            _message = (of, message.ToJsonString());
            return _message.Value.Json;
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
                ? cached.FetchedUtc + Interval
                : DateTime.MinValue;
        }
        if (DateTime.UtcNow < _nextFetch) return;

        _fetching = true;
        var provider = settings.Provider;
        try
        {
            _nextFetch = DateTime.UtcNow + Interval;
            var last = _report?.Query == query ? _report : null;
            var (body, lastModified, expires) = await FetchAsync(provider, last?.LastModified);
            // MET Norway asks not to be asked again before its answer runs out.
            if (expires?.UtcDateTime is { } until && until > _nextFetch) _nextFetch = until;
            _report = body is null
                ? last! with { FetchedUtc = DateTime.UtcNow }
                : new Report(query, DateTime.UtcNow, provider, body, lastModified);
            Log.Write($"weather: {provider} {(body is null ? "unchanged" : "answered")}");
            SaveCache(_report);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException
            or InvalidOperationException or UriFormatException)
        {
            _nextFetch = DateTime.UtcNow + Retry;
            // Addresses can hold a key, and some messages repeat them.
            var why = error switch
            {
                HttpRequestException { StatusCode: { } status } => $"status {(int)status}",
                JsonException => error.Message,
                _ => error.GetType().Name,
            };
            Log.Write($"weather: {provider}: {why}");
        }
        finally
        {
            _fetching = false;
        }
    }

    /// <summary>The answer of the source; a null body means it has not changed since <paramref name="since"/>.</summary>
    private async Task<(string? Body, DateTimeOffset? LastModified, DateTimeOffset? Expires)> FetchAsync(
        string provider, DateTimeOffset? since)
    {
        switch (provider)
        {
            case "met-norway":
            {
                using var request = new HttpRequestMessage(HttpMethod.Get,
                    $"https://api.met.no/weatherapi/locationforecast/2.0/complete?lat={Latitude}&lon={Longitude}");
                request.Headers.IfModifiedSince = since;
                using var response = await Http.SendAsync(request);
                var expires = response.Content.Headers.Expires;
                if (since is not null && response.StatusCode == HttpStatusCode.NotModified) return (null, since, expires);
                response.EnsureSuccessStatusCode();
                var body = await response.Content.ReadAsStringAsync();
                Require(JsonNode.Parse(body)?["properties"]?["timeseries"] is JsonArray { Count: > 0 });
                return (body, response.Content.Headers.LastModified, expires);
            }
            case "openweathermap":
            {
                var key = Secret.Reveal(settings.OpenWeatherMapKey);
                if (key.Length == 0) throw new JsonException("no key entered");
                var query = $"?lat={Latitude}&lon={Longitude}&units=metric&appid={Uri.EscapeDataString(key)}";
                var current = JsonNode.Parse(await Http.GetStringAsync("https://api.openweathermap.org/data/2.5/weather" + query));
                var forecast = JsonNode.Parse(await Http.GetStringAsync("https://api.openweathermap.org/data/2.5/forecast" + query));
                Require(current?["weather"] is JsonArray && forecast?["list"] is JsonArray);
                return (new JsonObject { ["current"] = current, ["forecast"] = forecast }.ToJsonString(), null, null);
            }
            case "custom":
            {
                if (settings.CustomAddress.Length == 0) throw new JsonException("no address entered");
                var address = settings.CustomAddress.Replace("{latitude}", Latitude).Replace("{longitude}", Longitude)
                    .Replace("{key}", Uri.EscapeDataString(Secret.Reveal(settings.CustomKey)));
                var body = await Http.GetStringAsync(address);
                Require(JsonNode.Parse(body)?["current"]?["weather_code"] is not null);
                return (body, null, null);
            }
            default:
            {
                var body = await Http.GetStringAsync($"https://api.open-meteo.com/v1/forecast?latitude={Latitude}&longitude={Longitude}"
                    + "&current=weather_code,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,dew_point_2m,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m"
                    + ",rain,showers,snowfall,snow_depth,temperature_2m,apparent_temperature,relative_humidity_2m,is_day"
                    + "&hourly=temperature_2m,weather_code,precipitation_probability,is_day&forecast_hours=25"
                    + "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max"
                    + "&forecast_days=6&timezone=auto");
                Require(JsonNode.Parse(body)?["current"] is not null);
                return (body, null, null);
            }
        }
    }

    private static void Require(bool expected)
    {
        if (!expected) throw new JsonException("an answer of an unexpected shape");
    }

    private static HttpClient CreateClient()
    {
        var handler = new HttpClientHandler { AutomaticDecompression = DecompressionMethods.All };
        var client = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(20), MaxResponseContentBufferSize = 2 << 20 };
        // MET Norway refuses applications that do not say who they are.
        client.DefaultRequestHeaders.UserAgent.ParseAdd($"AlmScape/{AppInfo.Version} (+https://github.com/mareskav/AlmScape)");
        return client;
    }

    private static Report? LoadCache()
    {
        try
        {
            if (!File.Exists(CachePath)) return null;
            var report = JsonSerializer.Deserialize<Report>(File.ReadAllText(CachePath));
            if (report?.Body is null || report.Provider is null) return null;
            JsonNode.Parse(report.Body);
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
