using System.Diagnostics;
using System.Text.RegularExpressions;

namespace AlmScape;

/// <summary>What of a text or an error may leave the computer in a report.</summary>
internal static partial class ReportText
{
    private const int MaxText = 200;

    // Where a path, an address or an e-mail begins, everything after it goes too: a folder name with a space in it
    // would otherwise leave its second half behind.
    [GeneratedRegex(@"[\\/@~]|\b[A-Za-z]:")]
    private static partial Regex Place();

    [GeneratedRegex("\"[^\"]*(\"|$)|(?<![A-Za-z])'[^']*('|$)")]
    private static partial Regex Quoted();

    // Host and file names, IP addresses, and anything long enough to be a key or a token.
    [GeneratedRegex(@"[\w-]+(\.[\w-]+)*\.[A-Za-z]{2,}|\d+(\.\d+){3}|[0-9A-Fa-f]*(:[0-9A-Fa-f]*){2,}|[\w+=-]{24,}")]
    private static partial Regex Named();

    [GeneratedRegex(@"[^\x20-\x7e]+|\s+")]
    private static partial Regex Spaces();

    [GeneratedRegex(@"[^A-Za-z0-9_.<>+`]")]
    private static partial Regex NotInName();

    public static string Scrub(string text)
    {
        text = Spaces().Replace(Quoted().Replace(text, "_"), " ");
        if (Place().Match(text) is { Success: true } place)
        {
            // Back to the start of that word, such as the scheme of an address.
            var start = text.LastIndexOf(' ', place.Index);
            text = text[..(start + 1)] + "_";
        }
        text = Named().Replace(text, "_").Trim();
        return text.Length > MaxText ? text[..MaxText] : text;
    }

    public static string Name(string name)
    {
        var clean = NotInName().Replace(name, "");
        return clean.Length == 0 ? "unknown" : clean.Length > 120 ? clean[..120] : clean;
    }

    /// <summary>The program's own methods on the way to an error. Nothing of what they worked with.</summary>
    public static string[] Frames(Exception error) =>
    [
        .. new StackTrace(error, fNeedFileInfo: false).GetFrames()
            .Select(frame => frame.GetMethod())
            .Where(method => method?.DeclaringType?.Namespace?.StartsWith("AlmScape", StringComparison.Ordinal) == true)
            .Select(method => Name($"{method!.DeclaringType!.Name}.{method.Name}"))
            .Take(10),
    ];

    [GeneratedRegex(@"^ANGLE \([^,]+, (?<name>.+?)( Direct3D.*| \(0x[0-9A-Fa-f]+\).*|, [^,]*)?\)?$")]
    private static partial Regex Angle();

    [GeneratedRegex(@" ?\(0x[0-9A-Fa-f]+\)")]
    private static partial Regex DeviceId();

    /// <summary>The graphics card's name, without the driver and its version around it.</summary>
    public static string Gpu(string renderer)
    {
        var match = Angle().Match(renderer);
        var name = Scrub(DeviceId().Replace(match.Success ? match.Groups["name"].Value : renderer, ""));
        return name.Length == 0 ? "unknown" : name;
    }

    public static string ScreenClass(Size size) => (Math.Max(size.Width, size.Height), Math.Min(size.Width, size.Height)) switch
    {
        (1920, 1080) => "fhd",
        (2560, 1440) => "qhd",
        (3840, 2160) => "4k",
        _ => "other",
    };
}
