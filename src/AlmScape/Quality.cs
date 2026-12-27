using System.Globalization;
using System.Text.Json;

namespace AlmScape;

/// <summary>Frame rate, resolution and effects, as a message for the renderer.</summary>
internal static class Quality
{
    public static readonly (string Id, string Name)[] Levels =
    [
        ("low", "Low (15 fps)"), ("balanced", "Balanced (24 fps)"), ("high", "High (30 fps, full resolution)"),
        ("custom", "Custom (settings file)"),
    ];

    public static string Message(Settings settings, bool onBattery)
    {
        var (fps, scale) = onBattery && settings.LowerOnBattery ? (15, 0.5) : settings.Quality switch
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
        });
    }
}
