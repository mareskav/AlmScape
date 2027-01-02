using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.Json;

namespace AlmScape;

/// <summary>
/// Asks GitHub once a day whether there is a newer release. A copy put there by the installer can also download the
/// next one and install it; a portable exe is only told about it.
/// </summary>
internal sealed class UpdateService(Settings settings)
{
    private const string Releases = "https://github.com/mareskav/AlmScape/releases";
    private const string Latest = "https://api.github.com/repos/mareskav/AlmScape/releases/latest";

    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromMinutes(5) };
    private static readonly string Folder = Path.Combine(Path.GetTempPath(), "AlmScape-update");

    // Not at the very start: at logon the network may not be there yet.
    private DateTime _next = DateTime.UtcNow.AddMinutes(1);
    private bool _asking;
    private bool _byHand;
    private Task<bool> _check = Task.FromResult(true);
    private Task _fetch = Task.CompletedTask;
    private DateTime _retry;
    private readonly Dictionary<string, string> _digests = [];

    /// <summary>Removes the installer left by an update; one still at work stays until the next start.</summary>
    public static void CleanUp()
    {
        try
        {
            if (Directory.Exists(Folder)) Directory.Delete(Folder, true);
        }
        catch (Exception error)
        {
            Log.Write($"update: {error.Message}");
        }
    }

    /// <summary>The newer version, such as 0.3.0; null when none is known.</summary>
    public string? Newer { get; private set; }

    /// <summary>The page to get it from. Built here, so that no address from the answer is ever opened.</summary>
    public string Page => $"{Releases}/tag/v{Newer}";

    /// <summary>Whether this copy was put here by the installer, so the next installer can replace it.</summary>
    public static bool CanInstall => File.Exists(Path.Combine(AppContext.BaseDirectory, "unins000.exe"));

    /// <summary>The downloaded and checked installer of <see cref="Newer"/>; null until there is one.</summary>
    public string? Ready { get; private set; }

    /// <summary>
    /// Whether to install it now. One try for a version: a setup that fails must not be run again at every start.
    /// </summary>
    public bool Due => Ready is not null
        && (Requested || settings.AutoUpdate && settings.CheckForUpdates && settings.UpdateTried != Newer);

    /// <summary>The user has asked for this install, so it does not wait for the settings window to close.</summary>
    public bool Requested { get; private set; }

    /// <summary>The Store updates its own copy, which must not send anybody to another one.</summary>
    public static bool CanCheck => !Package.Is;

    /// <summary>Asks now, also with the daily check switched off. False if GitHub could not be asked.</summary>
    public Task<bool> CheckNowAsync()
    {
        _byHand = true;
        if (!_asking) _check = AskAsync();
        return _check;
    }

    /// <summary>Downloads <see cref="Newer"/> and has it installed. False if there is nothing to install.</summary>
    public async Task<bool> InstallNowAsync()
    {
        await _check;
        if (Ready is null)
        {
            if (!_asking && Newer is not null) _fetch = FetchAsync();
            await _fetch;
        }
        return Requested = Ready is not null;
    }

    /// <summary>A version not reported before has turned up.</summary>
    public event Action? Found;

    public void Tick()
    {
        if (!CanCheck) return;
        if (!settings.CheckForUpdates)
        {
            if (!_byHand) Newer = Ready = null;
            _next = DateTime.MinValue;      // switched on again, it asks at once
            return;
        }
        if (!_asking && DateTime.UtcNow >= _next) _check = AskAsync();
        // Switched on after the version was found.
        else if (!_asking && Newer is not null && Ready is null && Wanted && DateTime.UtcNow >= _retry) _fetch = FetchAsync();
    }

    /// <summary>Whether <see cref="Newer"/> is going to be installed without anybody being asked.</summary>
    public bool Wanted => CanInstall && settings.AutoUpdate && settings.UpdateTried != Newer;

    /// <summary>
    /// Writes down the one try. False if it could not be: the program must then stay, or it would try at every start.
    /// </summary>
    public bool Claim()
    {
        settings.UpdateTried = Newer;
        return settings.Save();
    }

    /// <summary>
    /// Starts the installer, which replaces this copy and starts the new one. The program has to exit right after,
    /// and give up its mutex before, or the setup refuses to go on.
    /// </summary>
    public bool Install()
    {
        try
        {
            // It has lain in the temp folder since the download.
            if (!Matches(File.ReadAllBytes(Ready!), Path.GetFileName(Ready!)))
                throw new InvalidDataException("the downloaded setup has changed");
            // /MERGETASKS: "Start with Windows" stays as the user has it now, not as it was ticked at setup.
            Process.Start(new ProcessStartInfo(Ready!)
            {
                // /old: what setup starts again if it cannot put the new one in.
                Arguments = "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /MERGETASKS=!autostart /update=1"
                    + $" /old=\"{Application.ExecutablePath}\"",
                UseShellExecute = false,
            })!.Dispose();
            Log.Write($"update: installing {Newer}");
            return true;
        }
        catch (Exception error)
        {
            Log.Write($"update: {error.Message}");
            return false;
        }
    }

    private bool Matches(byte[] bytes, string name) => _digests.TryGetValue(name, out var digest)
        && digest.Equals($"sha256:{Convert.ToHexString(SHA256.HashData(bytes))}", StringComparison.OrdinalIgnoreCase);

    private async Task FetchAsync()
    {
        _asking = true;
        try
        {
            var version = Newer!;
            var arch = RuntimeInformation.ProcessArchitecture == Architecture.Arm64 ? "arm64" : "x64";
            var name = $"AlmScape-Setup-{version}-{arch}.exe";
            // The address is built here; the answer only supplies the checksum to hold the file against.
            var bytes = await Http.GetByteArrayAsync($"{Releases}/download/v{version}/{name}");
            if (!Matches(bytes, name)) throw new InvalidDataException($"{name} does not match its checksum");
            Directory.CreateDirectory(Folder);
            var path = Path.Combine(Folder, name);
            await File.WriteAllBytesAsync(path, bytes);
            if (version == Newer) Ready = path;
        }
        catch (Exception error)
        {
            Log.Write($"update: {error.Message}");
            _retry = DateTime.UtcNow.AddHours(1);
        }
        finally
        {
            _asking = false;
        }
    }

    private async Task<bool> AskAsync()
    {
        _asking = true;
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, Latest);
            // GitHub refuses requests that do not say what they are.
            request.Headers.UserAgent.ParseAdd("AlmScape");
            using var response = await Http.SendAsync(request);
            response.EnsureSuccessStatusCode();
            using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            _next = DateTime.UtcNow.AddDays(1);
            var tag = json.RootElement.GetProperty("tag_name").GetString();
            if (!settings.CheckForUpdates && !_byHand
                || !System.Version.TryParse(tag?.TrimStart('v'), out var latest)
                || !System.Version.TryParse(AppInfo.Version, out var own)
                || latest <= own) return true;
            // Also for a version already known: its files may not all have been there the first time.
            _digests.Clear();
            foreach (var asset in json.RootElement.GetProperty("assets").EnumerateArray())
                if (asset.TryGetProperty("digest", out var digest) && digest.GetString() is { } sum)
                    _digests[asset.GetProperty("name").GetString()!] = sum;
            if (latest.ToString() == Newer) return true;
            Newer = latest.ToString();
            Ready = null;
            Log.Write($"update: {Newer} is available");
            Found?.Invoke();
            return true;
        }
        catch (Exception error)
        {
            Log.Write($"update: {error.Message}");
            _next = DateTime.UtcNow.AddHours(1);
            return false;
        }
        finally
        {
            _asking = false;
        }
    }
}
