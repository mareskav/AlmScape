using System.Text.Json.Nodes;

namespace AlmScape;

/// <summary>
/// Weather warnings of OpenWeatherMap's One Call 4.0, which passes on those of national services. It takes a key of
/// its own subscription. The answer for a place only numbers the warnings; each is then asked for once.
/// </summary>
internal static class OpenWeatherAlerts
{
    private const string Api = "https://api.openweathermap.org/data/4.0/onecall/";
    public const string Page = "https://openweathermap.org/";
    // Each warning costs a call of the day's allowance.
    private const int Most = 10;

    /// <summary>What is in force or announced, and who issued it. <paramref name="get"/> gives the body of an address.</summary>
    public static async Task<(IReadOnlyList<Warning> Warnings, string Senders)> FetchAsync(Func<string, Task<string>> get,
        Dictionary<string, JsonNode> known, double latitude, double longitude, string key, DateTimeOffset now)
    {
        var appid = "appid=" + Uri.EscapeDataString(key);
        var place = FormattableString.Invariant($"lat={latitude:0.##}&lon={longitude:0.##}");
        var current = JsonNode.Parse(await get($"{Api}current?{place}&{appid}"));
        var data = current?["data"] as JsonArray ?? throw new InvalidOperationException("no weather answered");
        var ids = (data.FirstOrDefault()?["alerts"] as JsonArray ?? [])
            .Select(id => (string?)id).OfType<string>().Take(Most).ToList();
        foreach (var gone in known.Keys.Except(ids).ToList()) known.Remove(gone);
        foreach (var id in ids.Where(id => !known.ContainsKey(id)))
            known[id] = JsonNode.Parse(await get($"{Api}alert/{Uri.EscapeDataString(id)}?{appid}"))
                ?? throw new InvalidOperationException("an empty warning");

        var read = ids.Select(id => Read(known[id]))
            .Where(alert => alert.Warning.Until is not { } end || end > now)
            .ToList();
        var warnings = read.Select(alert => alert.Warning)
            .GroupBy(warning => warning.Event)
            .Select(parts => new Warning(parts.Key, "", parts.Min(part => part.From),
                parts.Any(part => part.Until is null) ? null : parts.Max(part => part.Until)))
            .OrderBy(warning => warning.From)
            .ToList();
        return (warnings, string.Join(", ", read.Select(alert => alert.Sender).Where(name => name.Length > 0).Distinct()));
    }

    private static (Warning Warning, string Sender) Read(JsonNode alert)
    {
        DateTimeOffset? Time(string name) =>
            alert[name] is { } value ? DateTimeOffset.FromUnixTimeSeconds((long)value) : null;
        // The name of the event is at times left empty; its kind then stands for it.
        var name = (string?)alert["event"];
        if (string.IsNullOrWhiteSpace(name))
            name = string.Join(", ", (alert["tags"] as JsonArray ?? []).Select(tag => (string?)tag));
        return (new Warning(name.Length > 0 ? name : T("Weather warning"), "", Time("start"), Time("end")),
            (string?)alert["sender_name"] ?? "");
    }
}
