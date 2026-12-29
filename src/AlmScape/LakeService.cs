using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AlmScape;

/// <summary>The air temperature at the lakes of the views, for the ice on them, when that is asked for.</summary>
internal sealed class LakeService(Settings settings)
{
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(30);
    private static readonly TimeSpan Retry = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan TooOld = TimeSpan.FromHours(3);
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(20), MaxResponseContentBufferSize = 1 << 20 };

    private Dictionary<string, double> _temperatures = [];
    private DateTime _fetchedUtc;
    private DateTime _nextFetch;
    private bool _fetching;

    private bool Wanted => settings.IceAtTheView && settings.Weather == "live";

    /// <summary>°C at the lake of the view; null when not asked for, without a lake or without a recent answer.</summary>
    public double? Temperature(string view) =>
        Wanted && DateTime.UtcNow - _fetchedUtc < TooOld && _temperatures.TryGetValue(view, out var degrees) ? degrees : null;

    /// <summary>Called often from the UI thread; fetches only when an answer is due.</summary>
    public async void Tick()
    {
        if (!Wanted || _fetching || DateTime.UtcNow < _nextFetch) return;
        _fetching = true;
        try
        {
            _nextFetch = DateTime.UtcNow + Interval;
            // All of them at once: the request then says nothing about which one is shown, or about the user.
            var lakes = Views.Lakes.ToList();
            string List(Func<(double Latitude, double Longitude, double Level), double> of) =>
                string.Join(',', lakes.Select(lake => of(lake.Value).ToString(CultureInfo.InvariantCulture)));
            var body = await Http.GetStringAsync("https://api.open-meteo.com/v1/forecast?current=temperature_2m"
                + $"&latitude={List(l => l.Latitude)}&longitude={List(l => l.Longitude)}&elevation={List(l => l.Level)}");
            var answer = JsonNode.Parse(body);
            var places = answer as JsonArray ?? [answer?.DeepClone()];
            var found = new Dictionary<string, double>();
            for (var i = 0; i < Math.Min(places.Count, lakes.Count); i++)
                if (places[i]?["current"]?["temperature_2m"] is JsonValue value && value.TryGetValue(out double degrees))
                    found[lakes[i].Key] = degrees;
            (_temperatures, _fetchedUtc) = (found, DateTime.UtcNow);
            Log.Write($"lakes: {found.Count} answered");
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException
            or InvalidOperationException)
        {
            _nextFetch = DateTime.UtcNow + Retry;
            Log.Write($"lakes: {error.Message}");
        }
        finally
        {
            _fetching = false;
        }
    }
}
