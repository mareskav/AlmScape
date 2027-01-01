using System.Text.Json;

namespace AlmScape;

/// <summary>The views the renderer has pictures for: one JSON file each, written by scene/build.py.</summary>
internal static class Views
{
    /// <summary>Read once: the files come out of the exe.</summary>
    public static IReadOnlyList<(string Id, string Name, string Country)> All => Found.Value;

    private static readonly Lazy<IReadOnlyList<(string Id, string Name, string Country)>> Found = new(Read);

    private static readonly Dictionary<string, (double Latitude, double Longitude, double Level, bool Lake)> Where = [];

    private static readonly Dictionary<string, string[]> Kinds = [];

    /// <summary>Not good enough to be offered yet; shown only where a file named "debug" lies beside the settings.</summary>
    private static readonly string[] Unfinished = ["oirase", "plitvice"];

    /// <summary>What the view shows, for choosing among them.</summary>
    public static IReadOnlyList<string> KindsOf(string id)
    {
        _ = All; // filled while reading
        return Kinds.GetValueOrDefault(id, []);
    }

    /// <summary>Where each view is; the height is that of its lake, or of the viewpoint without one.</summary>
    public static IReadOnlyDictionary<string, (double Latitude, double Longitude, double Level, bool Lake)> Places
    {
        get
        {
            _ = All; // filled while reading
            return Where;
        }
    }

    private static List<(string Id, string Name, string Country)> Read()
    {
        var views = new List<(string Id, string Name, string Country)>();
        var debug = File.Exists(Path.Combine(Settings.Folder, "debug"));
        foreach (var file in Directory.EnumerateFiles(WebAssets.Folder, "*.json"))
        {
            if (!debug && Unfinished.Contains(Path.GetFileNameWithoutExtension(file))) continue;
            try
            {
                using var document = JsonDocument.Parse(File.ReadAllText(file));
                // Other JSON files lie there too, such as those of the tree sheets; only views have a name.
                if (document.RootElement.TryGetProperty("name", out var name) && name.GetString() is { } title)
                {
                    var country = document.RootElement.TryGetProperty("country", out var where) ? where.GetString() : null;
                    var id = Path.GetFileNameWithoutExtension(file);
                    views.Add((id, title, country ?? ""));
                    if (document.RootElement.TryGetProperty("kinds", out var kinds))
                        Kinds[id] = [.. kinds.EnumerateArray().Select(kind => kind.GetString()!)];
                    var root = document.RootElement;
                    if (root.TryGetProperty("latitude", out var latitude) && root.TryGetProperty("longitude", out var longitude)
                        && root.TryGetProperty("height", out var height))
                    {
                        var lake = root.TryGetProperty("lake", out var level);
                        Where[id] = (latitude.GetDouble(), longitude.GetDouble(), (lake ? level : height).GetDouble(), lake);
                    }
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
