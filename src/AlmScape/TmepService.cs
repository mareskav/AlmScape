using System.Text.Json;
using System.Text.Json.Nodes;

namespace AlmScape;

/// <summary>Readings of the user's own TMEP sensors for the forecast card.</summary>
internal sealed class TmepService(Settings settings)
{
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(2);
    /// <summary>A reading that could not be renewed for this long is no longer shown.</summary>
    private static readonly TimeSpan TooOld = TimeSpan.FromHours(1);
    // The fields the card shows; the rest, which tells more about the sensor, is dropped.
    private static readonly string[] Kept =
        ["nadpis", "umisteni", "teplota", "teplota_jednotka", "vlhkost", "vlhkost_jednotka", "tlak", "tlak_jednotka", "cas"];
    private static readonly HttpClient Http = CreateClient();

    private readonly Dictionary<string, (string Reading, DateTime FetchedUtc)> _readings = [];
    private DateTime _nextFetch;
    private string _addresses = "";
    private bool _fetching;

    /// <summary>The readings as a JSON array, in the order of the addresses.</summary>
    public JsonArray Readings => new((settings.UsesTmep ? settings.TmepSensors : [])
        .Where(address => _readings.TryGetValue(address, out var got) && DateTime.UtcNow - got.FetchedUtc < TooOld)
        .Select(address => JsonNode.Parse(_readings[address].Reading))
        .ToArray());

    /// <summary>Called often from the UI thread; fetches only with the card on and when readings are due.</summary>
    public async void Tick()
    {
        if (settings.ForecastCard == "off" || !settings.UsesTmep || settings.TmepSensors.Count == 0 || _fetching) return;
        var addresses = string.Join('\n', settings.TmepSensors);
        if (addresses == _addresses && DateTime.UtcNow < _nextFetch) return;

        _fetching = true;
        _addresses = addresses;
        _nextFetch = DateTime.UtcNow + Interval;
        try
        {
            var number = 0;
            foreach (var address in settings.TmepSensors.ToArray()) await FetchAsync(address, ++number);
        }
        finally
        {
            _fetching = false;
        }
    }

    private async Task FetchAsync(string address, int number)
    {
        // The address can hold a key, so the log names the sensor by its number only.
        try
        {
            var answer = JsonNode.Parse(await Http.GetStringAsync(Extended(address))) as JsonObject;
            if (answer?["teplota"] is null) throw new JsonException("no temperature");
            var reading = new JsonObject();
            foreach (var key in Kept)
                if (answer[key] is JsonValue value) reading[key] = value.DeepClone();
            _readings[address] = (reading.ToJsonString(), DateTime.UtcNow);
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or JsonException
            or InvalidOperationException or UriFormatException)
        {
            var why = error is HttpRequestException { StatusCode: { } status } ? $"status {(int)status}" : error.GetType().Name;
            Log.Write($"tmep sensor {number}: {why}");
        }
    }

    // The export of tmep.cz leaves out pressure, which is also where CO2 comes, unless asked for more.
    private static string Extended(string address) =>
        Uri.TryCreate(address, UriKind.Absolute, out var uri) && uri.Host == "tmep.cz"
            && uri.AbsolutePath == "/vystup-json.php" && !uri.Query.Contains("extended=")
            ? address + "&extended=1" : address;

    private static HttpClient CreateClient()
    {
        var client = new HttpClient { Timeout = TimeSpan.FromSeconds(20), MaxResponseContentBufferSize = 64 * 1024 };
        client.DefaultRequestHeaders.UserAgent.ParseAdd($"AlmScape/{AppInfo.Version}");
        return client;
    }
}
