namespace AlmScape;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        using var single = new Mutex(true, @"Local\AlmScape", out var first);
        if (!first) return;

        ApplicationConfiguration.Initialize();
        Log.Write($"start {AppInfo.Version}");
        WebAssets.Extract();
        Autostart.Refresh();
        Application.Run(new WallpaperContext());
    }
}
