using System.Globalization;
using System.Text.Json;

namespace AlmScape;

/// <summary>Frame rate, resolution and effects, as a message for the renderer.</summary>
internal static class Quality
{
    public static readonly (string Id, string Name)[] Levels =
    [
        ("low", "Low (15 fps, half resolution)"), ("balanced", "Balanced (24 fps, 75 % resolution)"), ("high", "High (30 fps, full resolution)"),
        ("custom", "Custom (settings file)"),
    ];

    public static bool OnBattery => SystemInformation.PowerStatus.PowerLineStatus == PowerLineStatus.Offline;

    public static string Message(Settings settings)
    {
        var (fps, scale) = OnBattery && settings.LowerOnBattery ? (15, 0.5) : settings.Quality switch
        {
            "low" => (15, 0.5),
            "high" => (30, 1.0),
            "custom" => (settings.Fps, settings.RenderScale),
            _ => (24, 0.75),
        };
        return JsonSerializer.Serialize(new
        {
            fps,
            scale,
            reflections = settings.Reflections,
            precipitation = settings.Precipitation,
            mist = settings.Mist,
            lightning = settings.Lightning,
            birds = settings.Birds,
            deer = settings.Deer,
            everyView = settings.SunAndMoonOnEveryView,
            sway = settings.MovingTrees,
        });
    }
}
