using System.Text.Json;

namespace AlmScape;

/// <summary>Asks GitHub once a day whether there is a newer release. Nothing is downloaded or installed.</summary>
internal sealed class UpdateService(Settings settings)
{
    private const string Releases = "https://github.com/mareskav/AlmScape/releases";
    private const string Latest = "https://api.github.com/repos/mareskav/AlmScape/releases/latest";

    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(20) };

    // Not at the very start: at logon the network may not be there yet.
    private DateTime _next = DateTime.UtcNow.AddMinutes(1);
    private bool _asking;

    /// <summary>The newer version, such as 0.3.0; null when none is known.</summary>
    public string? Newer { get; private set; }

    /// <summary>The page to get it from. Built here, so that no address from the answer is ever opened.</summary>
    public string Page => $"{Releases}/tag/v{Newer}";

    /// <summary>A version not reported before has turned up.</summary>
    public event Action? Found;

    public void Tick()
    {
        if (!settings.CheckForUpdates)
        {
            Newer = null;
            _next = DateTime.MinValue;      // switched on again, it asks at once
            return;
        }
        if (!_asking && DateTime.UtcNow >= _next) _ = AskAsync();
    }

    private async Task AskAsync()
    {
        _asking = true;
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, Latest);
            // GitHub refuses requests that do not say what they are.
            request.Headers.UserAgent.ParseAdd("AlmScape");
            using var response = await Http.SendAsync(request);
            response.EnsureSuccessStatusCode();
            using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            _next = DateTime.UtcNow.AddDays(1);
            var tag = json.RootElement.GetProperty("tag_name").GetString();
            if (!settings.CheckForUpdates
                || !System.Version.TryParse(tag?.TrimStart('v'), out var latest)
                || !System.Version.TryParse(AppInfo.Version, out var own)
                || latest <= own
                || latest.ToString() == Newer) return;
            Newer = latest.ToString();
            Log.Write($"update: {Newer} is available");
            Found?.Invoke();
        }
        catch (Exception error)
        {
            Log.Write($"update: {error.Message}");
            _next = DateTime.UtcNow.AddHours(1);
        }
        finally
        {
            _asking = false;
        }
    }
}
