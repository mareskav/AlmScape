using System.Security.Cryptography;
using System.Text.Json;

namespace AlmScape;

/// <summary>
/// The pictures of the views. Only one view is inside the program; those of another are downloaded from the
/// repository, at the tag of this version, when it is chosen, and kept. downloads.json, inside the program, says
/// how long each file is and what its hash is, so nothing else is ever taken. Used from the UI thread only.
/// </summary>
internal sealed class ViewFiles
{
    public const string BuiltIn = "eibsee";

    private sealed record Picture(string File, long Size, string Sha256);

    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromMinutes(2), MaxResponseContentBufferSize = 16_000_000 };

    private readonly Dictionary<string, Picture[]> _pictures = Read();
    private readonly HashSet<string> _current = []; // found to have the pictures of this version
    private readonly HashSet<string> _running = [];
    private readonly Dictionary<string, DateTime> _failed = []; // when to try again

    /// <summary>A download has begun or ended.</summary>
    public event Action? Changed;

    /// <summary>A view that cannot be shown could not be downloaded; said once until it succeeds.</summary>
    public event Action<string>? Failed;

    /// <summary>There are pictures to show, maybe those of an earlier version.</summary>
    public bool Usable(string view) => !_pictures.TryGetValue(view, out var pictures) || pictures.All(p => File.Exists(PathOf(p)));

    /// <summary>"ready", "missing", "downloading" or "failed".</summary>
    public string State(string view) => _running.Contains(view) ? "downloading"
        : Usable(view) ? "ready"
        : _failed.ContainsKey(view) ? "failed" : "missing";

    /// <summary>Downloads the view, if it lacks pictures or has those of another version.</summary>
    public void Want(string view)
    {
        if (!_pictures.TryGetValue(view, out var pictures) || _running.Contains(view)) return;
        if (_failed.TryGetValue(view, out var again) && DateTime.UtcNow < again) return;
        if (!Usable(view)) _current.Remove(view);
        if (_current.Contains(view)) return;
        if (pictures.All(p => Matches(p, ""))) _current.Add(view);
        else _ = DownloadAsync(view, pictures);
    }

    /// <summary>What failed may be tried again at once.</summary>
    public void Retry()
    {
        foreach (var view in _failed.Keys.ToArray()) _failed[view] = default;
    }

    private async Task DownloadAsync(string view, Picture[] pictures)
    {
        _running.Add(view);
        var said = false;
        try
        {
            Changed?.Invoke();
            var wanted = pictures.Where(p => !Matches(p, "")).ToArray();
            // All of them first, then in their places, so that old and new are not mixed for longer than that.
            foreach (var picture in wanted)
            {
                // Left by a download that was interrupted.
                if (Matches(picture, ".part")) continue;
                var bytes = await Http.GetByteArrayAsync(
                    $"https://raw.githubusercontent.com/mareskav/AlmScape/v{AppInfo.Version}/src/AlmScape/web/{picture.File}");
                if (bytes.Length != picture.Size || Convert.ToHexStringLower(SHA256.HashData(bytes)) != picture.Sha256)
                    throw new InvalidDataException($"{picture.File} is not the file expected");
                await File.WriteAllBytesAsync(PathOf(picture) + ".part", bytes);
            }
            foreach (var picture in wanted) File.Move(PathOf(picture) + ".part", PathOf(picture), overwrite: true);
            _current.Add(view);
            _failed.Remove(view);
            Log.Write($"download: {view} is ready");
        }
        catch (Exception error) when (error is HttpRequestException or TaskCanceledException or IOException
            or InvalidDataException or UnauthorizedAccessException)
        {
            Log.Write($"download: {view}: {error.Message}");
            said = !_failed.ContainsKey(view) && !Usable(view);
            _failed[view] = DateTime.UtcNow.AddMinutes(5);
        }
        finally
        {
            _running.Remove(view);
        }
        Changed?.Invoke();
        if (said) Failed?.Invoke(view);
    }

    private static string PathOf(Picture picture) => Path.Combine(WebAssets.Folder, picture.File);

    private static bool Matches(Picture picture, string suffix)
    {
        try
        {
            using var file = File.OpenRead(PathOf(picture) + suffix);
            return file.Length == picture.Size && Convert.ToHexStringLower(SHA256.HashData(file)) == picture.Sha256;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    private static Dictionary<string, Picture[]> Read()
    {
        using var list = typeof(ViewFiles).Assembly.GetManifestResourceStream("downloads.json")!;
        return JsonSerializer.Deserialize<Dictionary<string, Picture[]>>(list, JsonSerializerOptions.Web)!;
    }
}
