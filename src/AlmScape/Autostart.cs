using Microsoft.Win32;

namespace AlmScape;

/// <summary>"Start with Windows": a value under the current user's Run key.</summary>
internal static class Autostart
{
    private const string Key = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string Name = "AlmScape";

    public static bool Enabled
    {
        get
        {
            using var run = Registry.CurrentUser.OpenSubKey(Key);
            return run?.GetValue(Name) is not null;
        }
    }

    public static bool Set(bool enabled)
    {
        using var run = Registry.CurrentUser.CreateSubKey(Key);
        if (enabled) run.SetValue(Name, $"\"{Environment.ProcessPath}\"");
        else run.DeleteValue(Name, throwOnMissingValue: false);
        Log.Write($"autostart: {enabled}");
        return enabled;
    }

    /// <summary>A newer exe under another name takes over the entry.</summary>
    public static void Refresh()
    {
        if (Enabled) Set(true);
    }
}
