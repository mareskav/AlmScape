using System.Diagnostics;

namespace AlmScape;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        using var single = new Mutex(true, @"Local\AlmScape", out var first);
        ApplicationConfiguration.Initialize();
        Application.SetColorMode(SystemColorMode.System);
        if (!first)
        {
            // Also what somebody sees who starts a newer exe before leaving the old one.
            MessageBox.Show(T("AlmScape is already running. Its icon is in the notification area of the taskbar.") + "\n\n"
                + T("To start another version, choose Exit in the menu of that icon first."),
                "AlmScape", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }

        // Nobody watches a wallpaper: note the error and go on, instead of asking whether to quit.
        Application.ThreadException += (_, e) =>
        {
            Log.Write($"error: {e.Exception}");
            Reports.Current?.Crash(e.Exception);
        };
        AppDomain.CurrentDomain.UnhandledException += (_, e) =>
        {
            if (e.ExceptionObject is not Exception error) return;
            Log.Write($"fatal: {error}");
            Reports.Current?.Crash(error);
            // Noted as what it is, so the next start must not call it an unclean exit too.
            Reports.Current?.Ended();
        };
        Log.Write($"start {AppInfo.Version}");
        WebAssets.Extract();
        Autostart.Refresh();
        UpdateService.CleanUp();
        var context = new WallpaperContext();
        Application.Run(context);
        // The setup refuses to run while this is held.
        if (!context.InstallUpdate) return;
        single.Dispose();
        // Without a setup there is nothing to bring the wallpaper back.
        if (!context.Updates.Install()) Process.Start(Application.ExecutablePath).Dispose();
    }
}
