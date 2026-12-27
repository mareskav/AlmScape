using static AlmScape.Native;

namespace AlmScape;

/// <summary>
/// Places a window between the desktop icons and the static wallpaper.
/// This relies on undocumented Explorer behaviour, so everything that does is kept here.
/// </summary>
internal static class DesktopLayer
{
    private const uint WM_SPAWN_WORKER = 0x052C;

    public static bool Attach(IntPtr window, Rectangle screenBounds)
    {
        var progman = FindWindow("Progman", null);
        if (progman == IntPtr.Zero)
        {
            Log.Write("attach: Progman not found");
            return false;
        }

        SendMessageTimeout(progman, WM_SPAWN_WORKER, 0xD, 0x1, 0, 1000, out _);

        var defView = FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
        var raised = (GetWindowLongPtr(progman, GWL_EXSTYLE).ToInt64() & WS_EX_NOREDIRECTIONBITMAP) != 0;

        IntPtr parent;
        IntPtr after;
        if (raised && defView != IntPtr.Zero)
        {
            // Windows 11 24H2 and later: icons and wallpaper are both children of Progman.
            parent = progman;
            after = defView;
        }
        else
        {
            parent = FindWallpaperWorker();
            after = IntPtr.Zero;
            if (parent == IntPtr.Zero)
            {
                Log.Write("attach: wallpaper WorkerW not found");
                return false;
            }
        }

        var style = GetWindowLongPtr(window, GWL_STYLE).ToInt64();
        SetWindowLongPtr(window, GWL_STYLE, new IntPtr((style & ~WS_POPUP) | WS_CHILD));
        var exStyle = GetWindowLongPtr(window, GWL_EXSTYLE).ToInt64();
        SetWindowLongPtr(window, GWL_EXSTYLE, new IntPtr(exStyle | WS_EX_LAYERED));
        SetLayeredWindowAttributes(window, 0, 255, LWA_ALPHA);
        SetParent(window, parent);
        if (GetParent(window) != parent)
        {
            Log.Write("attach: SetParent failed");
            return false;
        }

        var origin = new POINT { X = screenBounds.X, Y = screenBounds.Y };
        ScreenToClient(parent, ref origin);
        SetWindowPos(window, after, origin.X, origin.Y, screenBounds.Width, screenBounds.Height,
            SWP_NOACTIVATE | SWP_SHOWWINDOW);

        Log.Write($"attach: ok ({(raised ? "Progman child" : "WorkerW")}) {screenBounds}");
        return true;
    }

    /// <summary>Older layout: the WorkerW that follows the window hosting the desktop icons.</summary>
    private static IntPtr FindWallpaperWorker()
    {
        var worker = IntPtr.Zero;
        EnumWindows((top, _) =>
        {
            if (FindWindowEx(top, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero)
                worker = FindWindowEx(IntPtr.Zero, top, "WorkerW", null);
            return true;
        }, IntPtr.Zero);
        return worker;
    }
}
