using System.Runtime.InteropServices;

namespace AlmScape;

/// <summary>Whether this copy runs from an MSIX package, as the one from the Microsoft Store does.</summary>
internal static class Package
{
    private const int NoPackage = 15700;    // APPMODEL_ERROR_NO_PACKAGE

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetCurrentPackageFullName(ref int length, char[]? name);

    public static bool Is { get; } = Detect();

    private static bool Detect()
    {
        var length = 0;
        return GetCurrentPackageFullName(ref length, null) != NoPackage;
    }
}
