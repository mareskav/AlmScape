using System.Diagnostics;
using System.Text.Json;

namespace AlmScape;

// What is typed rather than picked, and the looking up it needs. The page shows the results; the network
// requests and what gets saved are the program's alone.
internal sealed partial class SettingsForm
{
    private List<Place> _found = [];
    private int _search; // the latest one, so that a slow earlier answer is dropped
    private bool _locating;

    private static bool IsAddress(string address) => address.Length <= 2000 && Settings.IsAddress(address);

    private bool RefuseAddress(string at)
    {
        Say(at, T("The address has to start with https:// or http://."));
        return false;
    }

    private void Say(string at, string text) => Post(new { answer = "error", at, text });

    private void Done(string? at) => Post(new { answer = "done", at });

    /// <summary>An address as the page may show it. Its query can hold a key, so of the values only a sensor's
    /// number and the places to fill in stay.</summary>
    private static string Masked(string address)
    {
        var uri = new Uri(address);
        var query = string.Join('&', uri.Query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries)
            .Select(part => part.Split('=') is [var name, var value]
                ? $"{name}={(name == "id" || IsPlaceholder(Uri.UnescapeDataString(value)) ? Uri.UnescapeDataString(value) : "…")}"
                : "…"));
        var shown = uri.GetComponents(UriComponents.SchemeAndServer | UriComponents.Path, UriFormat.Unescaped);
        return query.Length > 0 ? $"{shown}?{query}" : shown;
    }

    private static bool IsPlaceholder(string value) => value is "{latitude}" or "{longitude}" or "{key}";

    private static bool SecretText(JsonElement value, Action<string> take)
    {
        var text = value.GetString()!.Trim();
        if (text.Length is 0 or > 200) return false;
        take(Secret.Hide(text));
        return true;
    }

    private bool SetCoordinates(string? text)
    {
        if (!Settings.TryParseCoordinates(text ?? "", out var latitude, out var longitude))
        {
            Say("coordinates", T("Enter two numbers: latitude -90 to 90, longitude -180 to 180."));
            return false;
        }
        // Typing a place means staying with it.
        if (latitude != _settings.Latitude || longitude != _settings.Longitude)
            (_settings.Latitude, _settings.Longitude, _settings.FollowLocation) = (latitude, longitude, false);
        return true;
    }

    private void MoveTo(double latitude, double longitude) =>
        (_settings.Latitude, _settings.Longitude) = (Math.Round(latitude, 4), Math.Round(longitude, 4));

    private async Task SearchAsync(string? text)
    {
        var search = ++_search;
        if (string.IsNullOrWhiteSpace(text) || text.Length > 100) return;
        try
        {
            var places = await Places.SearchAsync(text.Trim());
            if (IsDisposed || search != _search) return;
            _found = places;
            Post(new { answer = "found", places = places.Select(place => place.Name) });
            if (places.Count == 0) Say("place", T("Nothing found."));
        }
        // Network errors have many types; none of them may take the wallpaper down.
        catch (Exception error)
        {
            Log.Write($"settings window: search, {error.GetType().Name}");
            if (search != _search) return;
            Say("place", T("That did not work, see the log."));
        }
    }

    private void Pick(int index)
    {
        if (index < 0 || index >= _found.Count) return;
        var place = _found[index];
        MoveTo(place.Latitude, place.Longitude);
        _settings.FollowLocation = false;
        _settings.SetPlace(place.Name);
        Changed?.Invoke();
        Done("place");
    }

    /// <param name="following">Asked for by switching following on, which is taken back when it is not allowed.</param>
    private async Task LocateAsync(bool following)
    {
        if (_locating) return;
        _locating = true;
        var before = _settings.Coordinates;
        try
        {
            var position = await Places.CurrentAsync();
            if (IsDisposed) return;
            if (position is not { } found)
            {
                if (following)
                {
                    _settings.FollowLocation = false;
                    Changed?.Invoke();
                }
                Say("place", T("Windows does not allow it. Turn on location access for desktop apps, then try again."));
                using (Process.Start(new ProcessStartInfo("ms-settings:privacy-location") { UseShellExecute = true })) { }
                return;
            }
            // Changed or switched off while waiting.
            if (before != _settings.Coordinates || (following && !_settings.FollowLocation)) return;
            MoveTo(found.Latitude, found.Longitude);
            Changed?.Invoke();
            Done("place");
        }
        // Location errors have many types too.
        catch (Exception error)
        {
            Log.Write($"settings window: location, {error.GetType().Name}");
            Say("place", T("That did not work, see the log."));
        }
        finally
        {
            _locating = false;
        }
    }
}
