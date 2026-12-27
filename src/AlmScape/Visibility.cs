using System.Runtime.InteropServices;
using static AlmScape.Native;

namespace AlmScape;

/// <summary>Estimates how much of a monitor's desktop is hidden behind other windows.</summary>
internal static class Visibility
{
    private const int Columns = 64;
    private const int Rows = 36;

    public static List<Rectangle> CoveringWindows()
    {
        var own = (uint)Environment.ProcessId;
        var windows = new List<Rectangle>();
        EnumWindows((hwnd, _) =>
        {
            if (!IsWindowVisible(hwnd) || IsIconic(hwnd)) return true;
            GetWindowThreadProcessId(hwnd, out var pid);
            if (pid == own) return true;
            if (DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, out int cloaked, sizeof(int)) == 0 && cloaked != 0)
                return true;

            var exStyle = GetWindowLongPtr(hwnd, GWL_EXSTYLE).ToInt64();
            if ((exStyle & WS_EX_TRANSPARENT) != 0 && (exStyle & WS_EX_LAYERED) != 0) return true;

            if (ClassName(hwnd) is "Progman" or "WorkerW" or "Shell_TrayWnd" or "Shell_SecondaryTrayWnd")
                return true;

            if (DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, out RECT rect, Marshal.SizeOf<RECT>()) == 0)
                windows.Add(rect.ToRectangle());
            return true;
        }, IntPtr.Zero);
        return windows;
    }

    /// <summary>Fraction of the area covered by any of the windows, sampled on a grid.</summary>
    public static double Covered(Rectangle area, IReadOnlyList<Rectangle> windows)
    {
        var covered = 0;
        for (var row = 0; row < Rows; row++)
        {
            var y = area.Y + (int)((row + 0.5) * area.Height / Rows);
            for (var column = 0; column < Columns; column++)
            {
                var x = area.X + (int)((column + 0.5) * area.Width / Columns);
                foreach (var window in windows)
                {
                    if (!window.Contains(x, y)) continue;
                    covered++;
                    break;
                }
            }
        }
        return (double)covered / (Columns * Rows);
    }
}
