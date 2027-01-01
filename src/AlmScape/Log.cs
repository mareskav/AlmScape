namespace AlmScape;

internal static class Log
{
    private const long MaxBytes = 1_000_000;

    /// <summary>The tests point it elsewhere, so that their made-up failures are not read as real ones.</summary>
    public static string FilePath { get; set; } = Path.Combine(Settings.Folder, "host.log");

    public static void Write(string message)
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(FilePath)!);
            var info = new FileInfo(FilePath);
            if (info.Exists && info.Length > MaxBytes) info.Delete();
            File.AppendAllText(FilePath, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {message}{Environment.NewLine}");
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            // Logging must never take the wallpaper down.
        }
    }
}
