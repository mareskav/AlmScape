using System.Reflection;

namespace AlmScape;

internal static class AppInfo
{
    /// <summary>The &lt;Version&gt; from the project file, or the one given to the build.</summary>
    public static readonly string Version =
        typeof(AppInfo).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "dev";

    public static Icon Icon(Size size)
    {
        using var stream = typeof(AppInfo).Assembly.GetManifestResourceStream("app.ico")!;
        return new Icon(stream, size);
    }
}
