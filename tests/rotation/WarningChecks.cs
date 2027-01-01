using System.Text.Json;
using System.Xml.Linq;

namespace AlmScape.Tests;

/// <summary>Checks which warnings of a ČHMÚ file or a MeteoAlarm feed are told for a place.</summary>
internal static class WarningChecks
{
    private static readonly DateTimeOffset Now = new(2027, 1, 1, 12, 0, 0, TimeSpan.FromHours(1));

    private static string Info(string name, string severity, string from, string? until, string district = "4209",
        string language = "cs", string certainty = "Likely", string level = "2; yellow; Moderate") => $"""
        <info><language>{language}</language><event>{name}</event><severity>{severity}</severity>
        <certainty>{certainty}</certainty><onset>{from}</onset>{(until is null ? "" : $"<expires>{until}</expires>")}
        <parameter><valueName>awareness_level</valueName><value>{level}</value></parameter>
        <area><areaDesc>x</areaDesc><geocode><valueName>CISORP</valueName><value>{district}</value></geocode></area></info>
        """;

    private static XDocument File(string status, params string[] infos) => XDocument.Parse(
        $"<alert xmlns=\"urn:oasis:names:tc:emergency:cap:1.2\"><status>{status}</status><msgType>Update</msgType>"
        + string.Concat(infos) + "</alert>");

    private static string Entry(string title, string area, string expires = "2027-01-02T08:00:00+00:00",
        string type = "Alert", string certainty = "Likely") => $"""
        <entry><title>{title} issued for Somewhere - X</title>{area}<cap:event>as given</cap:event>
        <cap:onset>2027-01-01T18:00:00+00:00</cap:onset><cap:expires>{expires}</cap:expires>
        <cap:certainty>{certainty}</cap:certainty><cap:status>Actual</cap:status>
        <cap:message_type>{type}</cap:message_type></entry>
        """;

    private static void Abroad(Action<string, bool> check)
    {
        // A square around 48.5 N 17.5 E with a hole in its middle, longitude first as GeoJSON has it.
        using var outlines = JsonDocument.Parse("""
            {"features":[{"properties":{"code":"SK001"},"geometry":{"type":"Polygon","coordinates":[
              [[17,48],[18,48],[18,49],[17,49],[17,48]],
              [[17.4,48.4],[17.6,48.4],[17.6,48.6],[17.4,48.6],[17.4,48.4]]]}}]}
            """);
        string[] aliases = ["CODE,ALIAS_CODE,ALIAS_TYPE", "SK001,SK010,NUTS3", "SK002,SK021,NUTS3"];
        var codes = MeteoAlarm.Codes(outlines.RootElement, aliases, 48.1, 17.1);
        check("the areas holding a point, also by their NUTS codes", codes.SetEquals(["SK001", "SK010"]));
        check("a hole in an area is not of it",
            MeteoAlarm.Codes(outlines.RootElement, aliases, 48.5, 17.5).Count == 0);
        check("countries by where the point is, none far from Europe",
            MeteoAlarm.Candidates(48.1, 17.1).SequenceEqual(["austria", "hungary", "slovakia"])
            && MeteoAlarm.Candidates(40.7, -74).Count == 0);

        string Code(string code) => $"<cap:geocode><valueName>EMMA_ID</valueName><value>{code}</value></cap:geocode>";
        const string around = "<cap:polygon>48,17 48,18 49,18 49,17 48,17</cap:polygon>";
        var feed = XDocument.Parse("<feed xmlns=\"http://www.w3.org/2005/Atom\" xmlns:cap=\"urn:oasis:names:tc:emergency:cap:1.2\">"
            + Entry("Yellow Wind Warning", Code("SK001"))
            + Entry("Red Snow-ice Warning", around)
            + Entry("Green Rain Warning", Code("SK001"))
            + Entry("Orange Fog Warning", Code("SK999"))
            + Entry("Orange Flooding Warning", Code("SK001"), type: "Cancel")
            + Entry("Orange Thunderstorm Warning", Code("SK001"), expires: "2027-01-01T06:00:00+00:00")
            + Entry("Orange Avalanches Warning", Code("SK001"), certainty: "Unlikely")
            + Entry("Orange Something Warning", around)
            + "</feed>");
        var read = MeteoAlarm.Merge(MeteoAlarm.Read(feed, codes, 48.1, 17.1, Now));
        check("of a feed only what is meant for the point and in force, coloured and the gravest first",
            read.Select(warning => (warning.Event, warning.Severity)).SequenceEqual(
                [(Texts.T("{0}, red level", Texts.T("Snow and ice")), "Extreme"),
                    (Texts.T("{0}, orange level", "as given"), "Severe"), (Texts.T("Wind"), "Moderate")]));
    }

    private static void Named(Action<string, bool> check)
    {
        var warning = XDocument.Parse("<alert xmlns=\"urn:oasis:names:tc:emergency:cap:1.2\">"
            + "<info><language>sk-SK</language><senderName>Ústav</senderName></info>"
            + "<info><language>en-GB</language><senderName>Institute</senderName></info></alert>");
        check("a service is named by its warning, in English where it can", MeteoAlarm.Sender(warning) == "Institute");
        Warning Of(string country) => new("Wind", "Moderate", Now, null, Now,
            $"https://feeds.meteoalarm.org/api/v1/warnings/feeds-{country}/x");
        check("a kind warned of in two countries has no one service",
            MeteoAlarm.Merge([Of("austria"), Of("slovakia")]) is [{ Details: null }]
            && MeteoAlarm.Merge([Of("austria"), Of("austria")]) is [{ Details: not null }]);
    }

    public static void Run(Action<string, bool> check)
    {
        const string noon = "2027-01-01T12:00:00+01:00", evening = "2027-01-01T20:00:00+01:00",
            night = "2027-01-02T00:00:00+01:00", morning = "2027-01-02T08:00:00+01:00", past = "2027-01-01T06:00:00+01:00";
        var file = File("Actual",
            Info("Snow", "Moderate", evening, night), Info("Snow", "Moderate", night, morning),
            Info("Wind", "Severe", evening, null), Info("Gale", "Severe", evening, night, district: "1100"),
            Info("Frost", "Moderate", past, past), Info("Outlook", "Unknown", evening, night),
            Info("Nothing", "Minor", noon, null), Info("Ice", "Moderate", noon, null, certainty: "Unlikely"),
            Info("Green", "Moderate", noon, null, level: "1; green; Minor"),
            Info("Snow in English", "Moderate", evening, night, language: "en-GB"));

        var read = WarningService.Read(file, "4209", "cs", Now);
        check("only what is in force or announced for the district, the gravest first",
            read.Select(warning => warning.Event).SequenceEqual(["Wind", "Snow"]));
        check("parts of one warning make one, from the first to the last",
            read[1].From == DateTimeOffset.Parse(evening) && read[1].Until == DateTimeOffset.Parse(morning));
        check("without an end it lasts until called off", read[0].Until is null);
        check("other languages get the English one",
            WarningService.Read(file, "4209", "de", Now).Single().Event == "Snow in English");
        check("an exercise is not a warning",
            WarningService.Read(File("Exercise", Info("Wind", "Severe", noon, null)), "4209", "cs", Now).Count == 0);

        var newest = WarningService.Newest("""
            <a href="alert_cap_50_311019.xml">alert_cap_50_311019.xml</a>      31-Dec-2026 10:19   1
            <a href="alert_cap_50_010718.xml">alert_cap_50_010718.xml</a>      01-Jun-2026 07:18   1
            <a href="alert_cap_70_010900.xml">alert_cap_70_010900.xml</a>      01-Jan-2027 09:00   1
            """);
        check("the newest by date, not by name, and not of drought", newest?.Name == "alert_cap_50_311019.xml");

        Abroad(check);
        Named(check);
        OpenWeather(check);
    }

    private static void OpenWeather(Action<string, bool> check)
    {
        var asked = new List<string>();
        var start = Now.ToUnixTimeSeconds();
        Task<string> Get(string address)
        {
            asked.Add(address);
            return Task.FromResult(address.Contains("/current?")
                ? """{"data":[{"alerts":["a","b","old"]}]}"""
                : address.Contains("/alert/a?") ? $$"""{"sender_name":"NWS","event":"Wind","start":{{start}},"end":{{start + 3600}}}"""
                : address.Contains("/alert/b?") ? $$"""{"sender_name":"NWS","event":"","start":{{start + 60}},"end":{{start + 7200}},"tags":["Flood"]}"""
                : $$"""{"sender_name":"Gone","event":"Fog","start":{{start - 7200}},"end":{{start - 3600}}}""");
        }
        var known = new Dictionary<string, System.Text.Json.Nodes.JsonNode>();
        var (warnings, senders) = OpenWeatherAlerts.FetchAsync(Get, known, 40.7, -74, "k", Now).Result;
        check("OpenWeatherMap: what has not ended, an unnamed one by its kind",
            warnings.Select(warning => warning.Event).SequenceEqual(["Wind", "Flood"]));
        check("and it names who issued them", senders == "NWS");
        OpenWeatherAlerts.FetchAsync(Get, known, 40.7, -74, "k", Now).Wait();
        check("each warning is asked for only once", asked.Count == 5);
    }
}
