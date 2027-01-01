using System.Xml.Linq;

namespace AlmScape.Tests;

/// <summary>Checks which warnings of a ČHMÚ file are told for a district.</summary>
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
    }
}
