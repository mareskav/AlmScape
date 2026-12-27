using System.Text.Json;

namespace AlmScape;

/// <summary>The views the renderer has pictures for: one JSON file each, written by scene/build.py.</summary>
internal static class Views
{
    /// <summary>Read once: the files come out of the exe.</summary>
    public static IReadOnlyList<(string Id, string Name)> All => Found.Value;

    private static readonly Lazy<IReadOnlyList<(string Id, string Name)>> Found = new(Read);

    private static List<(string Id, string Name)> Read()
    {
        var views = new List<(string Id, string Name)>();
        foreach (var file in Directory.EnumerateFiles(WebAssets.Folder, "*.json"))
        {
            try
            {
                using var document = JsonDocument.Parse(File.ReadAllText(file));
                var name = document.RootElement.GetProperty("name").GetString();
                if (name is not null) views.Add((Path.GetFileNameWithoutExtension(file), name));
            }
            catch (Exception error) when (error is IOException or JsonException or KeyNotFoundException)
            {
                Log.Write($"view {Path.GetFileName(file)}: {error.Message}");
            }
        }
        return [.. views.OrderBy(v => v.Name, StringComparer.Ordinal)];
    }
}
