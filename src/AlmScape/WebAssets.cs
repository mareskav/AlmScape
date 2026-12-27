namespace AlmScape;

/// <summary>Writes the renderer out of the exe, where WebView2 can load it.</summary>
internal static class WebAssets
{
    private const string Prefix = "web/";

    public static readonly string Folder = Path.Combine(Settings.Folder, "web");

    public static void Extract()
    {
        Directory.CreateDirectory(Folder);
        var assembly = typeof(WebAssets).Assembly;
        foreach (var name in assembly.GetManifestResourceNames().Where(n => n.StartsWith(Prefix, StringComparison.Ordinal)))
        {
            try
            {
                using var source = assembly.GetManifestResourceStream(name)!;
                using var target = File.Create(Path.Combine(Folder, name[Prefix.Length..]));
                source.CopyTo(target);
            }
            // The browser of a run that has just ended may still hold the file; the old one mostly does.
            catch (Exception error) when (error is IOException or UnauthorizedAccessException)
            {
                Log.Write($"web files: {error.Message}");
            }
        }
    }
}
