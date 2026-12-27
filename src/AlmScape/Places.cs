using System.Globalization;
using System.Text.Json;
using Windows.Devices.Geolocation;

namespace AlmScape;

internal sealed record Place(string Name, double Latitude, double Longitude)
{
    public override string ToString() => Name;
}

/// <summary>Finds coordinates, by a name or for this computer. Both only when the user asks in the location dialog.</summary>
internal static class Places
{
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(20) };

    public static async Task<List<Place>> SearchAsync(string name)
    {
        var language = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
        using var json = JsonDocument.Parse(await Http.GetStringAsync(
            $"https://geocoding-api.open-meteo.com/v1/search?count=8&language={language}&name={Uri.EscapeDataString(name)}"));
        // No "results" at all when nothing matches.
        if (!json.RootElement.TryGetProperty("results", out var results)) return [];
        return [.. results.EnumerateArray().Select(found => new Place(
            string.Join(", ", new[] { "name", "admin1", "country" }
                .Select(key => found.TryGetProperty(key, out var part) ? part.GetString() : null)
                .Where(part => !string.IsNullOrEmpty(part))),
            found.GetProperty("latitude").GetDouble(),
            found.GetProperty("longitude").GetDouble()))];
    }

    /// <summary>Where Windows thinks this computer is; null when it is not allowed to say.</summary>
    public static async Task<(double Latitude, double Longitude)?> CurrentAsync()
    {
        if (await Geolocator.RequestAccessAsync() != GeolocationAccessStatus.Allowed) return null;
        var position = await new Geolocator().GetGeopositionAsync(TimeSpan.FromMinutes(10), TimeSpan.FromSeconds(20));
        var point = position.Coordinate.Point.Position;
        return (point.Latitude, point.Longitude);
    }
}
