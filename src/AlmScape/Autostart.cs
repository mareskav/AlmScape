using System.Security;
using Microsoft.Win32;

namespace AlmScape;

/// <summary>"Start with Windows": a value under the current user's Run key.</summary>
internal static class Autostart
{
    private const string Key = @"Software\Microsoft\Windows\CurrentVersion\Run";
    // Where Task Manager and Windows Settings note that they have switched an entry off.
    private const string ApprovedKey = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
    private const string Name = "AlmScape";

    // An odd first byte means switched off there; no value means it never was.
    public static bool Enabled =>
        Read(Key) is not null && !(Read(ApprovedKey) is byte[] { Length: > 0 } state && state[0] % 2 == 1);

    private static object? Read(string key)
    {
        using var opened = Registry.CurrentUser.OpenSubKey(key);
        return opened?.GetValue(Name);
    }

    /// <summary>A newer exe under another name takes over the entry; whether it is switched on stays.</summary>
    public static void Refresh()
    {
        if (Read(Key) is not null) Set(true, keepApproval: true);
    }

    public static void Set(bool enabled, bool keepApproval = false)
    {
        try
        {
            using var run = Registry.CurrentUser.CreateSubKey(Key);
            if (enabled) run.SetValue(Name, $"\"{Environment.ProcessPath}\"");
            else run.DeleteValue(Name, throwOnMissingValue: false);
            if (!keepApproval)
            {
                using var approved = Registry.CurrentUser.OpenSubKey(ApprovedKey, writable: true);
                approved?.DeleteValue(Name, throwOnMissingValue: false);
            }
            Log.Write($"autostart: {enabled}");
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or SecurityException)
        {
            Log.Write($"autostart: {error.Message}");
        }
    }
}
