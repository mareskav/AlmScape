using System.Text.Json;

namespace AlmScape;

/// <summary>The views the renderer has pictures for: one JSON file each, written by scene/build.py.</summary>
internal static class Views
{
    /// <summary>Read once: the files come out of the exe.</summary>
    public static IReadOnlyList<(string Id, string Name, string Country)> All => Found.Value;

    private static readonly Lazy<IReadOnlyList<(string Id, string Name, string Country)>> Found = new(Read);

    private static readonly Dictionary<string, (double Latitude, double Longitude, double Level)> Water = [];

    /// <summary>Where the views with a lake are, and how high the lake lies.</summary>
    public static IReadOnlyDictionary<string, (double Latitude, double Longitude, double Level)> Lakes
    {
        get
        {
            _ = All; // filled while reading
            return Water;
        }
    }

    private static List<(string Id, string Name, string Country)> Read()
    {
        var views = new List<(string Id, string Name, string Country)>();
        foreach (var file in Directory.EnumerateFiles(WebAssets.Folder, "*.json"))
        {
            try
            {
                using var document = JsonDocument.Parse(File.ReadAllText(file));
                // Other JSON files lie there too, such as those of the tree sheets; only views have a name.
                if (document.RootElement.TryGetProperty("name", out var name) && name.GetString() is { } title)
                {
                    var country = document.RootElement.TryGetProperty("country", out var where) ? where.GetString() : null;
                    var id = Path.GetFileNameWithoutExtension(file);
                    views.Add((id, title, country ?? ""));
                    var root = document.RootElement;
                    if (root.TryGetProperty("lake", out var level) && root.TryGetProperty("latitude", out var latitude)
                        && root.TryGetProperty("longitude", out var longitude))
                        Water[id] = (latitude.GetDouble(), longitude.GetDouble(), level.GetDouble());
                }
            }
            catch (Exception error) when (error is IOException or JsonException)
            {
                Log.Write($"view {Path.GetFileName(file)}: {error.Message}");
            }
        }
        return [.. views.OrderBy(v => v.Name, StringComparer.Ordinal)];
    }
}
