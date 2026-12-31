using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace AlmScape.Tests;

/// <summary>Checks what reports may carry and that nothing goes without consent.</summary>
internal static partial class ReportChecks
{
    // What server/reports/worker.js refuses in a free text.
    [GeneratedRegex(@":\/\/|\\|@|~\/|\/(home|Users)\/|\d{1,3}(\.\d{1,3}){3}|[0-9a-f]*(:[0-9a-f]*){2,}", RegexOptions.IgnoreCase)]
    private static partial Regex Refused();

    private sealed class Server : HttpMessageHandler
    {
        public List<string> Taken { get; } = [];
        public HttpStatusCode Answer { get; set; } = HttpStatusCode.NoContent;

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
        {
            Taken.Add(request.Content!.ReadAsStringAsync(cancel).Result);
            return Task.FromResult(new HttpResponseMessage(Answer));
        }
    }

    public static void Run(Action<string, bool> check)
    {
        Texts(check);

        var folder = Path.Combine(Path.GetTempPath(), $"almscape-reports-{Guid.NewGuid():N}");
        var file = Path.Combine(folder, "reports.json");
        var now = new DateTime(2026, 12, 31, 12, 0, 0, DateTimeKind.Utc);
        var server = new Server();
        var settings = new Settings();
        Reports Start() => new(settings, folder, "https://reports.invalid/v1/report", server, () => now);
        void Run(Reports reports, int seconds, string? view = "eibsee")
        {
            for (var i = 0; i < seconds; i++)
            {
                now = now.AddSeconds(1);
                reports.Tick(view, 24, false, () => [Environment.ProcessId]);
                if (i % 60 == 30) reports.Renderer("fps=23.9");
            }
        }

        check("without an address there is nothing to ask about", !new Reports(settings, folder, "").Unanswered);
        check("a plain http address is not used", !new Reports(settings, folder, "http://reports.invalid/").Available);
        check("an unanswered question is asked", Start().Unanswered);
        foreach (var answer in new bool?[] { null, false })
        {
            settings.Reports = answer;
            var silent = Start();
            silent.Started();
            silent.Crash(new InvalidOperationException("x"));
            Run(silent, 900);
            silent.Ended();
            check($"with consent {answer?.ToString() ?? "not given yet"} nothing is kept or sent", server.Taken.Count == 0 && !File.Exists(file) && !File.Exists(Path.Combine(folder, "running")));
        }

        (settings.Reports, settings.ReportsTerms) = (true, Reports.Terms - 1);
        check("consent to less than is collected now is no consent", !Start().Allowed && Start().Unanswered);
        settings.ReportsTerms = Reports.Terms;

        var first = Start();
        first.Started();
        first.Crash(Thrown(@"Access to C:\Users\Jane Doe\secret.txt denied, key sk-0123456789abcdefghijklmnop"));
        first.Crash(Thrown("again"));
        check("a failure waits for the next start", server.Taken.Count == 0);
        Run(first, 120);
        check("and is not sent by the run it happened in", server.Taken.Count == 0);

        // The run before never ended.
        var second = Start();
        second.Started();
        Run(second, 120);
        var sent = string.Join('\n', server.Taken);
        check("then it is sent once, with the unclean end", server.Taken.Count == 2 && sent.Contains("UncleanExit"));
        check("nothing of its message goes", !sent.Contains("Jane") && !sent.Contains("secret") && !sent.Contains("sk-0123") && !sent.Contains("again"));
        check("only the program's own methods are named", sent.Contains("ReportChecks.Thrown"));
        check("fields are those the server takes", Fields(server.Taken[0]) == "app,arch,code,detail,frames,kind,os,source,type,v");

        server.Taken.Clear();
        second.Renderer("gpu=ANGLE (Qualcomm, Adreno (TM) X1-85 GPU (0x36334330) Direct3D11 vs_5_0 ps_5_0, D3D11)");
        second.Renderer("gpuMs=3.25");
        Run(second, 720);
        check("the day's report goes after ten minutes of drawing", server.Taken.Count == 1);
        var daily = server.Taken.FirstOrDefault() ?? "{}";
        check("with the fields the server takes", Fields(daily) == "app,arch,battery,cpu,firstDay,firstEver,firstMonth,firstWeek,fps,fpsTarget,gpu,gpuMs,kind,lang,memoryMb,monitors,os,quality,screen,v,view");
        check("the card without its driver", daily.Contains("\"gpu\":\"Adreno (TM) X1-85 GPU\""));
        check("the first ever says so", daily.Contains("\"firstEver\":true"));
        Run(second, 720);
        check("once a day only", server.Taken.Count == 1);
        now = now.AddDays(1);
        Run(second, 720);
        check("the next day again, no longer the first ever", server.Taken.Count == 2 && server.Taken[1].Contains("\"firstEver\":false") && server.Taken[1].Contains("\"firstDay\":true"));

        server.Taken.Clear();
        server.Answer = HttpStatusCode.ServiceUnavailable;
        now = now.AddDays(1);
        Run(second, 1800);
        check("a server that does not answer is tried again after an hour, not before", server.Taken.Count == 1);

        second.Crash(Thrown("kept"));
        settings.Reports = false;
        Run(second, 3600);
        check("taking consent back drops what waited", server.Taken.Count == 1 && !File.ReadAllText(file).Contains("Thrown"));

        second.Ended();
        Directory.Delete(folder, recursive: true);
    }

    private static Exception Thrown(string message)
    {
        try
        {
            throw new InvalidOperationException(message);
        }
        catch (InvalidOperationException error)
        {
            return error;
        }
    }

    private static string Fields(string report)
    {
        using var parsed = JsonDocument.Parse(report);
        return string.Join(',', parsed.RootElement.EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal));
    }

    private static void Texts(Action<string, bool> check)
    {
        (string Text, string[] Gone)[] cases =
        [
            (@"cannot open C:\Users\Jane Doe\AppData\x.log", ["Jane", "Doe", "AppData"]),
            ("cannot open /home/jane/x", ["jane"]),
            (@"share \\nas\photos is gone", ["nas", "photos"]),
            ("fetch https://example.com/json?key=abc123 failed", ["example", "abc123"]),
            ("no route to sensor.lan or 192.168.1.20 or fe80::1ff:fe23", ["sensor", "192", "fe80"]),
            ("mail jane@example.com bounced", ["jane", "example"]),
            ("token 9f8e7d6c5b4a39281706f5e4d3c2b1a0 rejected", ["9f8e"]),
            ("file 'My Secret Plans' missing", ["Secret"]),
        ];
        foreach (var (text, gone) in cases)
        {
            var clean = ReportText.Scrub(text);
            check($"scrubbed: {clean}", gone.All(part => !clean.Contains(part)) && !Refused().IsMatch(clean));
        }
        check("an ordinary shader error stays readable", ReportText.Scrub("ERROR: 0:12: 'foo' : undeclared identifier") is var shader
            && shader.Contains("undeclared identifier") && !Refused().IsMatch(shader));
        check("a long text is cut", ReportText.Scrub(string.Join(' ', Enumerable.Repeat("word", 100))).Length == 200);
    }
}
