using System.Globalization;
using System.Text.Json;
using Windows.Devices.Geolocation;

namespace AlmScape;

internal sealed record Place(string Name, double Latitude, double Longitude)
{
    public override string ToString() => Name;
}

/// <summary>Finds coordinates, by a name or for this computer, or the name of coordinates.</summary>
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

    /// <summary>The town at or near the coordinates; null out in the open sea and the like.</summary>
    public static async Task<string?> NameAsync(double latitude, double longitude)
    {
        // Two decimals, about a kilometre, are enough to name a town and tell less about the user.
        using var request = new HttpRequestMessage(HttpMethod.Get, string.Create(CultureInfo.InvariantCulture,
            $"https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&lat={latitude:0.##}&lon={longitude:0.##}&accept-language={CultureInfo.CurrentUICulture.TwoLetterISOLanguageName}"));
        // The service asks every application to say what it is.
        request.Headers.UserAgent.ParseAdd($"AlmScape/{AppInfo.Version.Split('+', ' ')[0]}");
        using var response = await Http.SendAsync(request);
        response.EnsureSuccessStatusCode();
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return json.RootElement.TryGetProperty("name", out var name) && name.GetString() is { Length: > 0 } found
            ? found
            : null;
    }

    /// <summary>Where Windows thinks this computer is, and how many metres it may be off; null when not allowed.</summary>
    public static async Task<(double Latitude, double Longitude, double Accuracy)?> CurrentAsync()
    {
        if (await Geolocator.RequestAccessAsync() != GeolocationAccessStatus.Allowed) return null;
        var position = await new Geolocator().GetGeopositionAsync(TimeSpan.FromMinutes(10), TimeSpan.FromSeconds(20));
        var point = position.Coordinate.Point.Position;
        return (point.Latitude, point.Longitude, position.Coordinate.Accuracy);
    }

    /// <summary>Metres between two places; a flat Earth is close enough for telling whether one has moved.</summary>
    public static double Distance(double latitude, double longitude, double toLatitude, double toLongitude)
    {
        const double degree = 111_195;
        var east = Math.IEEERemainder(toLongitude - longitude, 360) * Math.Cos((latitude + toLatitude) * Math.PI / 360);
        return degree * double.Hypot(toLatitude - latitude, east);
    }
}
