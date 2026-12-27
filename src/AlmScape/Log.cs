namespace AlmScape;

internal static class Log
{
    private const long MaxBytes = 1_000_000;

    public static readonly string FilePath = Path.Combine(Settings.Folder, "host.log");

    public static void Write(string message)
    {
        try
        {
            Directory.CreateDirectory(Settings.Folder);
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
