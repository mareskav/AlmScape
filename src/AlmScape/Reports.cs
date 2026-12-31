using System.Diagnostics;
using System.Globalization;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace AlmScape;

/// <summary>Opt-in reports: one summary a day and the program's failures. Nothing is kept or sent without consent,
/// and nothing that tells one installation from another. The server is in server/reports.</summary>
internal sealed class Reports
{
    /// <summary>Raised when reports start to carry more, so that everybody is asked again.</summary>
    public const int Terms = 1;

    private const int CrashesADay = 3;
    private static readonly TimeSpan DrawnBeforeReport = TimeSpan.FromMinutes(10);
    private static readonly TimeSpan CpuEvery = TimeSpan.FromMinutes(1);

    /// <summary>Set by the release build only, so that forks and local builds send nothing.</summary>
    public static readonly string BuiltInUrl = Assembly.GetExecutingAssembly()
        .GetCustomAttributes<AssemblyMetadataAttribute>().FirstOrDefault(a => a.Key == "ReportsUrl")?.Value ?? "";

    /// <summary>For the handlers of unhandled errors, which know nothing else.</summary>
    public static Reports? Current { get; set; }

    private sealed class State
    {
        public string? LastDay { get; set; }          // of the last daily report, yyyy-MM-dd in UTC
        public string? LastReport { get; set; }       // the last thing sent, for the user to read
        public string? CrashDay { get; set; }
        public List<string> CrashSeen { get; set; } = [];
        public List<string> Crashes { get; set; } = [];
    }

    private readonly record struct Key(string View, string Quality, bool Battery, int Target);

    private sealed class Sample
    {
        public double Fps, Cpu, Memory, GpuMs;
        public int FpsCount, CpuCount, GpuCount;
    }

    private readonly Settings _settings;
    private readonly string _url;
    private readonly string _file;
    private readonly string _marker;
    private readonly HttpClient _http;
    private readonly Func<DateTime> _now;
    private readonly object _lock = new();
    private readonly Dictionary<Key, Sample> _samples = [];
    private State _state = new();
    private int _waiting;                             // crashes of earlier runs, to be sent in this one
    private bool _sending;
    private bool _marked;                             // the mark of this run is on disk
    private DateTime _next;
    private DateTime _ticked;
    private TimeSpan _drawn;
    private Key? _key;
    private string _gpu = "unknown";
    private (DateTime At, Key Key, Dictionary<int, TimeSpan> Times)? _cpu;

    public Reports(Settings settings, string folder, string url, HttpMessageHandler? handler = null, Func<DateTime>? now = null)
    {
        _settings = settings;
        _url = Uri.TryCreate(url, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttps || uri.IsLoopback) ? url : "";
        _file = Path.Combine(folder, "reports.json");
        _marker = Path.Combine(folder, "running");
        // A redirect would take the report to another host, and a cookie would tie one report to the next.
        _http = new HttpClient(handler ?? new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false }) { Timeout = TimeSpan.FromSeconds(30) };
        _now = now ?? (() => DateTime.UtcNow);
        _next = _now() + TimeSpan.FromSeconds(10);      // soon: a program that keeps failing may not last
        Load();
    }

    /// <summary>Whether this build can send anything at all.</summary>
    public bool Available => _url.Length > 0;

    public bool Allowed => Available && _settings.Reports == true && _settings.ReportsTerms >= Terms;

    /// <summary>Whether the user still has to be asked, or asked again.</summary>
    public bool Unanswered => Available && (_settings.Reports is null || _settings.Reports == true && _settings.ReportsTerms < Terms);

    public string? LastReport => _state.LastReport;

    /// <summary>Notes that the program runs. A mark left by the run before means that it did not end as it should.</summary>
    public void Started()
    {
        if (File.Exists(_marker)) Crash("unclean", "UncleanExit", null, "");
        _waiting = _state.Crashes.Count;
        if (Allowed) Mark();
        else Ended();
    }

    private void Mark()
    {
        Write(_marker, "");
        _marked = true;
    }

    /// <summary>The program ends as it should, or its error has been noted.</summary>
    public void Ended()
    {
        _marked = false;
        try
        {
            File.Delete(_marker);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            Log.Write($"reports: {error.GetType().Name}");
        }
    }

    public void Crash(Exception error) =>
        Crash("host", error.GetType().Name, error.HResult, "", ReportText.Frames(error));

    public void Crash(string source, string type, long? code, string detail, string[]? frames = null)
    {
        lock (_lock)
        {
            if (!Allowed || Common() is not { } report) return;
            var day = Day();
            if (_state.CrashDay != day) (_state.CrashDay, _state.CrashSeen) = (day, []);
            var seen = $"{source} {type} {code} {string.Join(' ', frames ?? [])}";
            if (_state.CrashSeen.Count >= CrashesADay || _state.CrashSeen.Contains(seen)) return;
            _state.CrashSeen.Add(seen);

            report["kind"] = "crash";
            report["source"] = source;
            report["type"] = ReportText.Name(type);
            report["code"] = code;
            report["detail"] = ReportText.Scrub(detail);
            report["frames"] = new JsonArray([.. (frames ?? []).Select(frame => (JsonNode)frame)]);
            _state.Crashes.Add(report.ToJsonString());
            // A computer that is never online must not collect them for ever.
            if (_state.Crashes.Count > 10) _state.Crashes.RemoveAt(0);
            Save();
        }
    }

    /// <summary>Takes what the renderer says, and only the kinds listed here.</summary>
    public void Renderer(string message)
    {
        if (message == "webgl context lost") Crash("webgl", "ContextLost", null, "");
        else if (After(message, "renderer error: ") is { } error) Crash("webgl", "RendererError", null, error);
        else if (After(message, "gpu=") is { } gpu) _gpu = ReportText.Gpu(gpu);
        else if (_key is { } key && Number(message, "fps=") is { } fps)
        {
            var sample = SampleOf(key);
            sample.Fps += fps;
            sample.FpsCount++;
        }
        else if (_key is { } drawn && Number(message, "gpuMs=") is { } ms)
        {
            var sample = SampleOf(drawn);
            sample.GpuMs += ms;
            sample.GpuCount++;
        }
    }

    /// <summary>Twice a second. <paramref name="view"/> is what is being drawn, or null when nothing is.
    /// <paramref name="processes"/> are those of the program, or null while their load says nothing of the wallpaper.</summary>
    public void Tick(string? view, int target, bool battery, Func<IEnumerable<int>>? processes)
    {
        var now = _now();
        var passed = now - _ticked;
        _ticked = now;
        if (!Allowed)
        {
            Forget();
            return;
        }
        if (!_marked) Mark();
        _key = view is null ? null : new Key(view, _settings.Quality, battery, target);
        if (_key is not null && passed < TimeSpan.FromSeconds(5)) _drawn += passed; // not the hours asleep
        Measure(now, processes);
        // Also with nothing drawn: the failures of a wallpaper that never starts are those most worth having.
        if (!_sending && now >= _next) _ = SendAsync();
    }

    /// <summary>Consent is gone: so is everything that waited to be sent.</summary>
    private void Forget()
    {
        _samples.Clear();
        _cpu = null;
        _key = null;
        _drawn = default;
        if (_marked) Ended();
        lock (_lock)
        {
            if (_state.Crashes.Count == 0 && _state.CrashSeen.Count == 0) return;
            _state.Crashes.Clear();
            _state.CrashSeen.Clear();
            _waiting = 0;
            Save();
        }
    }

    private Sample SampleOf(Key key) => _samples.TryGetValue(key, out var sample) ? sample : _samples[key] = new Sample();

    /// <summary>The share of the whole computer's processor, over a minute of undisturbed drawing.</summary>
    private void Measure(DateTime now, Func<IEnumerable<int>>? processes)
    {
        if (_key is not { } key || processes is null || _cpu is { } running && running.Key != key)
        {
            _cpu = null;
            return;
        }
        if (_cpu is { } started && now - started.At < CpuEvery) return;
        var times = new Dictionary<int, TimeSpan>();
        long memory = 0;
        try
        {
            foreach (var id in processes())
            {
                try
                {
                    using var process = Process.GetProcessById(id);
                    times[id] = process.TotalProcessorTime;
                    memory += process.PrivateMemorySize64;
                }
                // Gone meanwhile, or not ours to look into.
                catch (Exception error) when (error is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception) { }
            }
        }
        catch (Exception error) when (error is InvalidOperationException or COMException)
        {
            _cpu = null;
            return;
        }
        if (_cpu is { } before && now - before.At < CpuEvery * 2)
        {
            var used = times.Where(t => before.Times.ContainsKey(t.Key)).Sum(t => (t.Value - before.Times[t.Key]).TotalSeconds);
            var sample = SampleOf(key);
            sample.Cpu += 100 * used / ((now - before.At).TotalSeconds * Environment.ProcessorCount);
            sample.Memory += memory / 1048576.0;
            sample.CpuCount++;
        }
        _cpu = (now, key, times);
    }

    private async Task SendAsync()
    {
        _sending = true;
        try
        {
            while (Allowed && _waiting > 0 && _state.Crashes.Count > 0)
            {
                var crash = _state.Crashes[0];
                if (await PostAsync(crash) is Answer.Later) return;
                lock (_lock)
                {
                    _state.Crashes.Remove(crash);
                    _waiting--;
                    Save();
                }
            }
            var day = Day();
            if (!Allowed || _state.LastDay == day || _drawn < DrawnBeforeReport || Daily() is not { } report) return;
            switch (await PostAsync(report))
            {
                case Answer.Later:
                    return;
                // Refused as it is: the same again would be refused too.
                case Answer.Refused:
                    _next = _now().Date.AddDays(1);
                    return;
            }
            _state.LastDay = day;
            _samples.Clear();
            Save();
        }
        finally
        {
            _sending = false;
        }
    }

    private enum Answer { Taken, Refused, Later }

    private async Task<Answer> PostAsync(string report)
    {
        try
        {
            using var content = new StringContent(report);
            content.Headers.ContentType = new("application/json");
            using var response = await _http.PostAsync(_url, content);
            var status = (int)response.StatusCode;
            if (response.IsSuccessStatusCode)
            {
                _state.LastReport = report;
                Save();
                return Answer.Taken;
            }
            Log.Write($"reports: refused with {status}");
            if (status is 400 or 413 or 415) return Answer.Refused;
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException)
        {
            Log.Write($"reports: {error.GetType().Name}");
        }
        _next = _now().AddHours(1);
        return Answer.Later;
    }

    /// <summary>Today's summary, once something has been measured.</summary>
    private string? Daily()
    {
        var measured = _samples.Where(s => s.Value.FpsCount > 0 && s.Value.CpuCount > 0).ToArray();
        if (measured.Length == 0 || Common() is not { } report) return null;
        var (key, sample) = measured.MaxBy(s => s.Value.FpsCount);

        var today = _now().Date;
        var last = DateTime.TryParseExact(_state.LastDay, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
            ? d : (DateTime?)null;
        var screens = Screen.AllScreens;

        report["kind"] = "daily";
        report["lang"] = Texts.Language is "cs" or "de" or "fr" or "pl" or "es" ? Texts.Language : "en";
        report["firstDay"] = last != today;
        report["firstWeek"] = last is not { } week
            || (ISOWeek.GetYear(week), ISOWeek.GetWeekOfYear(week)) != (ISOWeek.GetYear(today), ISOWeek.GetWeekOfYear(today));
        report["firstMonth"] = last is not { } month || (month.Year, month.Month) != (today.Year, today.Month);
        report["firstEver"] = last is null;
        report["gpu"] = _gpu;
        report["view"] = key.View;
        report["quality"] = key.Quality;
        report["battery"] = key.Battery;
        report["fpsTarget"] = key.Target;
        report["fps"] = Math.Round(Math.Clamp(sample.Fps / sample.FpsCount, 0, 500), 1);
        report["cpu"] = Math.Round(Math.Clamp(sample.Cpu / sample.CpuCount, 0, 100), 1);
        report["memoryMb"] = (int)Math.Clamp(sample.Memory / sample.CpuCount, 0, 65536);
        report["gpuMs"] = sample.GpuCount > 0 ? Math.Round(Math.Clamp(sample.GpuMs / sample.GpuCount, 0, 10000), 2) : null;
        report["monitors"] = Math.Clamp(screens.Length, 1, 16);
        report["screen"] = ReportText.ScreenClass((Screen.PrimaryScreen ?? screens[0]).Bounds.Size);
        return report.ToJsonString();
    }

    /// <summary>What every report says, or null for a build the server would not know.</summary>
    private static JsonObject? Common()
    {
        var arch = RuntimeInformation.ProcessArchitecture switch
        {
            Architecture.X64 => "x64",
            Architecture.Arm64 => "arm64",
            _ => null,
        };
        if (arch is null || !System.Version.TryParse(AppInfo.Version, out var version) || version.Build < 0) return null;
        return new JsonObject
        {
            ["v"] = 1,
            ["app"] = version.ToString(3),
            ["arch"] = arch,
            ["os"] = Environment.OSVersion.Version.Build,
        };
    }

    private string Day() => _now().ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static string? After(string message, string start) =>
        message.StartsWith(start, StringComparison.Ordinal) ? message[start.Length..] : null;

    private static double? Number(string message, string start) =>
        double.TryParse(After(message, start), NumberStyles.Float, CultureInfo.InvariantCulture, out var number)
        && double.IsFinite(number) && number >= 0 ? number : null;

    private void Load()
    {
        try
        {
            if (File.Exists(_file)) _state = JsonSerializer.Deserialize<State>(File.ReadAllText(_file)) ?? new State();
            _state.CrashSeen ??= [];
            _state.Crashes ??= [];
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or JsonException)
        {
            Log.Write($"reports: {error.GetType().Name}");
        }
    }

    private void Save() => Write(_file, JsonSerializer.Serialize(_state));

    private static void Write(string path, string text)
    {
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(path, text);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            Log.Write($"reports: {error.GetType().Name}");
        }
    }
}
