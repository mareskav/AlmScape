using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AlmScape;

/// <summary>The weather at the places of the views, for the ice on their lakes and the fog and clouds, when asked for.</summary>
internal sealed class ViewWeatherService(Settings settings)
{
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(30);
    private static readonly TimeSpan Retry = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan TooOld = TimeSpan.FromHours(3);
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(20), MaxResponseContentBufferSize = 1 << 20 };

    private Dictionary<string, JsonObject> _current = [];
    private DateTime _fetchedUtc;
    private DateTime _nextFetch;
    private bool _fetching;

    private bool Wanted => (settings.IceAtTheView || settings.CloudsAtTheView) && settings.Weather == "live";
    private bool Fresh => Wanted && DateTime.UtcNow - _fetchedUtc < TooOld;

    /// <summary>°C at the lake of the view; null when not asked for, without a lake or without a recent answer.</summary>
    public double? LakeTemperature(string view) =>
        settings.IceAtTheView && Views.Places.TryGetValue(view, out var place) && place.Lake
        && Current(view)?["temperature_2m"] is JsonValue value && value.TryGetValue(out double degrees) ? degrees : null;

    /// <summary>The weather at the place of the view, for its fog and clouds; null when not asked for or not recent.</summary>
    public JsonObject? Sky(string view) => settings.CloudsAtTheView ? Current(view) : null;

    private JsonObject? Current(string view) => Fresh && _current.TryGetValue(view, out var current) ? current : null;

    /// <summary>Called often from the UI thread; fetches only when an answer is due.</summary>
    public async void Tick()
    {
        if (!Wanted || _fetching || DateTime.UtcNow < _nextFetch) return;
        _fetching = true;
        try
        {
            _nextFetch = DateTime.UtcNow + Interval;
            // All of them at once: the request then says nothing about which one is shown, or about the user.
            var views = Views.Places.ToList();
            string List(Func<(double Latitude, double Longitude, double Level, bool Lake), double> of) =>
                string.Join(',', views.Select(view => of(view.Value).ToString(CultureInfo.InvariantCulture)));
            var body = await Http.GetStringAsync("https://api.open-meteo.com/v1/forecast"
                + "?current=temperature_2m,weather_code,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,dew_point_2m,visibility"
                + $"&latitude={List(v => v.Latitude)}&longitude={List(v => v.Longitude)}&elevation={List(v => v.Level)}");
            var answer = JsonNode.Parse(body);
            var places = answer as JsonArray ?? [answer?.DeepClone()];
            var found = new Dictionary<string, JsonObject>();
            for (var i = 0; i < Math.Min(places.Count, views.Count); i++)
                if (places[i]?["current"] is JsonObject current)
                    found[views[i].Key] = current.DeepClone().AsObject();
            (_current, _fetchedUtc) = (found, DateTime.UtcNow);
            Log.Write($"weather at the views: {found.Count} answered");
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException
            or InvalidOperationException)
        {
            _nextFetch = DateTime.UtcNow + Retry;
            Log.Write($"weather at the views: {error.Message}");
        }
        finally
        {
            _fetching = false;
        }
    }
}
