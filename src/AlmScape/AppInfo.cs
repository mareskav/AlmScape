using System.Reflection;

namespace AlmScape;

internal static class AppInfo
{
    /// <summary>The &lt;Version&gt; from the project file, or the one given to the build.</summary>
    public static readonly string Version =
        typeof(AppInfo).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "dev";
}
