using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace AlmScape;

/// <summary>
/// The settings window: a page in WebView2. The page only asks; what may be changed, and to what, is decided
/// here. Its messages are never logged, because keys and private addresses come through them. A saved key is
/// never sent to the page, only that there is one.
/// </summary>
internal sealed partial class SettingsForm : Form
{
    private const string Page = "https://almscape.invalid/settings.html";

    private readonly Settings _settings;
    private readonly TrayMenu _menu;
    private readonly UpdateService _updates;
    private readonly WarningService _warnings;
    private readonly ViewFiles _files;
    private readonly Reports _reports;
    private readonly WebView2 _view = new()
    {
        Dock = DockStyle.Fill, DefaultBackgroundColor = SystemColors.Control, AllowExternalDrop = false,
    };
    private bool _ready;
    private string? _wantedTab; // until the page can be told
    private string _updateSaid = ""; // what became of asking for an update by hand

    /// <summary>A setting or Paused has been changed in the window.</summary>
    public event Action? Changed;

    public SettingsForm(Settings settings, TrayMenu menu, UpdateService updates, WarningService warnings, ViewFiles files,
        Reports reports)
    {
        (_reports, _warnings) = (reports, warnings);
        (_settings, _menu, _updates, _files) = (settings, menu, updates, files);
        Text = T("AlmScape settings");
        Icon = AppInfo.Icon(SystemInformation.IconSize);
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.FromPoint(Cursor.Position).WorkingArea.Size;
        Size Fit(int width, int height)
        {
            var size = LogicalToDeviceUnits(new Size(width, height));
            return new Size(Math.Min(size.Width, area.Width), Math.Min(size.Height, area.Height));
        }
        Size = Fit(960, 660);
        MinimumSize = Fit(720, 520);
        Controls.Add(_view);
        // Autostart and the like may have been changed elsewhere meanwhile.
        Activated += (_, _) => Push();
    }

    public async Task StartAsync(CoreWebView2Environment environment)
    {
        await _view.EnsureCoreWebView2Async(environment);
        var core = _view.CoreWebView2;
        var options = core.Settings;
        options.AreDefaultContextMenusEnabled = false;
        options.AreDevToolsEnabled = false;
        options.IsStatusBarEnabled = false;
        options.AreBrowserAcceleratorKeysEnabled = false;
        options.AreHostObjectsAllowed = false;
        options.IsGeneralAutofillEnabled = false;
        options.IsPasswordAutosaveEnabled = false;
        options.IsSwipeNavigationEnabled = false;
        core.SetVirtualHostNameToFolderMapping("almscape.invalid",
            WebAssets.Folder, CoreWebView2HostResourceAccessKind.Allow);
        // The page stays where it is and opens nothing.
        core.NavigationStarting += (_, e) => e.Cancel = e.Uri != Page;
        core.FrameNavigationStarting += (_, e) => e.Cancel = true;
        core.NewWindowRequested += (_, e) => e.Handled = true;
        core.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
        core.DownloadStarting += (_, e) => e.Cancel = true;
        core.WebMessageReceived += (_, e) =>
        {
            if (e.Source != Page) return;
            try
            {
                using var message = JsonDocument.Parse(e.WebMessageAsJson);
                Receive(message.RootElement);
            }
            // Every kind, and only its name: left to the general handler, its text could reach the log
            // with a part of the message in it.
            catch (Exception error)
            {
                Log.Write($"settings window: bad message, {error.GetType().Name}");
            }
        };
        core.ProcessFailed += (_, failure) =>
        {
            Log.Write($"settings window: process failed: {failure.ProcessFailedKind}");
            // The next "Settings…" makes it anew. Not from inside the browser's own event.
            if (failure.ProcessFailedKind is CoreWebView2ProcessFailedKind.BrowserProcessExited
                or CoreWebView2ProcessFailedKind.RenderProcessExited) BeginInvoke(Close);
        };
        core.Navigate(Page);
    }

    /// <summary>Brings the page to one of its tabs.</summary>
    public void ShowTab(string? tab)
    {
        _wantedTab = tab ?? _wantedTab;
        if (!_ready || _wantedTab is null) return;
        Post(new { answer = "tab", tab = _wantedTab });
        _wantedTab = null;
    }

    /// <summary>Tells the page how things stand. It shows nothing else.</summary>
    public void Push()
    {
        if (!_ready || IsDisposed) return;
        Text = T("AlmScape settings");
        var screens = Screen.AllScreens;
        var shown = screens.Select(screen => _settings.ViewFor(screen.DeviceName)).Distinct().ToArray();
        Post(new
        {
            language = Texts.Language,
            words = Texts.Words,
            paused = _menu.Paused,
            version = AppInfo.Version,
            newer = _updates.Newer,
            updateSaid = _updateSaid.Length > 0 ? T(_updateSaid) : "",
            views = Views.All.Select(view => new
            {
                id = view.Id, name = T(view.Name), country = T(view.Country), kinds = Views.KindsOf(view.Id).Select(T), files = _files.State(view.Id),
                favourite = _settings.Favourites.Contains(view.Id),
            }),
            view = shown.Length == 1 ? shown[0] : null,
            monitors = screens.Select((screen, i) => new
            {
                id = screen.DeviceName,
                number = i + 1,
                main = screen.Primary,
                width = screen.Bounds.Width,
                height = screen.Bounds.Height,
                view = _settings.ViewFor(screen.DeviceName),
            }),
            languages = Texts.Languages.Select(language => new { id = language.Id, name = T(language.Name) }),
            languageChoice = _settings.Language,
            autostart = Autostart.Enabled,
            warnings = _settings.Warnings,
            warningSource = _settings.WarningSource,
            warningsSaid = _warnings.Said,
            checkForUpdates = _settings.CheckForUpdates,
            autoUpdate = _settings.AutoUpdate,
            canCheck = UpdateService.CanCheck,
            canInstall = UpdateService.CanInstall,
            canReport = _reports.Available,
            reports = _reports.Allowed,
            hasReport = _reports.LastReport is not null,
            // What a group of buttons or a list offers, under the name of the setting it changes.
            lists = new
            {
                timeOfDay = Named(Settings.TimesOfDay),
                season = Named(Settings.Seasons),
                weather = Named(WeatherService.Modes),
                provider = Named(WeatherService.Providers),
                warningSource = Named(Settings.WarningSources),
                forecastCard = Named(Settings.Corners),
                forecastView = Named(Settings.ForecastViews),
                rotation = Named(Settings.Rotations),
                quality = Quality.Levels.Select(level => new { id = level.Id, name = level.Id == "custom" ? T("Custom") : T(level.Name) }),
            },
            timeOfDay = _settings.TimeOfDay,
            rotation = _settings.Rotation,
            season = _settings.Season,
            weather = _settings.Weather,
            provider = _settings.Provider,
            sunAndMoon = _settings.SunAndMoonOnEveryView,
            iceAtTheView = _settings.IceAtTheView,
            cloudsAtTheView = _settings.CloudsAtTheView,
            // Dragged elsewhere, none of the corners is chosen, so that any of them can be.
            forecastCard = _settings.CardOffset is null || _settings.ForecastCard == "off" ? _settings.ForecastCard : "",
            // Where the card stands, for the picture of it which can be dragged.
            cardCorner = _settings.ForecastCard,
            cardAt = _settings.CardOffset,
            forecastView = _settings.ForecastView,
            cardTransparency = _settings.CardTransparency,
            cardSize = _settings.CardSize,
            quality = _settings.Quality,
            loweredOnBattery = _settings.LowerOnBattery && Quality.OnBattery,
            fps = _settings.Fps,
            renderScale = Percent(_settings.RenderScale),
            lowerOnBattery = _settings.LowerOnBattery,
            pauseWhenCovered = Percent(_settings.PauseWhenCovered),
            reflections = _settings.Reflections,
            precipitation = _settings.Precipitation,
            mist = _settings.Mist,
            lightning = _settings.Lightning,
            birds = _settings.Birds,
            deer = _settings.Deer,
            tmep = _settings.UsesTmep,
            sensorTemperature = _settings.SensorTemperature,
            sensorHumidity = _settings.SensorHumidity,
            sensorPressure = _settings.SensorPressure,
            sensorCo2 = _settings.SensorCo2,
            movingTrees = _settings.MovingTrees,
            place = _settings.Place is { } place ? T(place) : null,
            coordinates = _settings.Coordinates,
            followLocation = _settings.FollowLocation,
            lookUpPlaceNames = _settings.LookUpPlaceNames,
            hasOpenWeatherMapKey = _settings.OpenWeatherMapKey.Length > 0,
            shownAddress = _settings.CustomAddress.Length > 0 ? Masked(_settings.CustomAddress) : null,
            hasCustomKey = _settings.CustomKey.Length > 0,
            sensors = _settings.TmepSensors.Select(Masked),
        });
    }

    private void Post(object message)
    {
        if (!_ready || IsDisposed) return;
        try
        {
            _view.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(message));
        }
        // The browser process is gone, and its event has not come yet.
        catch (Exception error) when (error is InvalidOperationException or COMException)
        {
            Log.Write($"settings window: {error.GetType().Name}");
        }
    }

    private static IEnumerable<object> Named((string Id, string Name)[] choices) =>
        choices.Select(choice => new { id = choice.Id, name = T(choice.Name) });

    private static int Percent(double share) => (int)Math.Round(share * 100);

    private static bool Offers((string Id, string Name)[] choices, string? id) => choices.Any(choice => choice.Id == id);

    /// <summary>Takes a text which is one of these.</summary>
    private static bool One((string Id, string Name)[] choices, JsonElement value, Action<string> take)
    {
        var id = value.GetString();
        if (!Offers(choices, id)) return false;
        take(id!);
        return true;
    }

    /// <summary>Takes a whole number within these bounds.</summary>
    private static bool Within(int least, int most, JsonElement value, Action<int> take)
    {
        if (!value.TryGetInt32(out var number) || number < least || number > most) return false;
        take(number);
        return true;
    }

    private static bool Switch(JsonElement value, Action<bool> take)
    {
        take(value.GetBoolean());
        return true;
    }

    /// <summary>Stars the backgrounds of the chosen kinds and shows one of them; none chosen stars none.</summary>
    private void Like(JsonElement views)
    {
        var chosen = views.EnumerateArray().Select(view => view.GetString()).ToHashSet();
        _settings.Favourites = [.. Views.All.Where(view => chosen.Contains(view.Id)).Select(view => view.Id)];
        if (_settings.Favourites.Count == 0) return;
        if (!_settings.Favourites.Contains(_settings.View)) _settings.View = _settings.Favourites[0];
        // A monitor with a background of another kind goes back to the common one.
        foreach (var monitor in _settings.MonitorViews.Where(pair => !_settings.Favourites.Contains(pair.Value)).Select(pair => pair.Key).ToList())
            _settings.MonitorViews.Remove(monitor);
    }

    /// <summary>Takes a corner and the card's distance from its edges, as dragged on the picture of the screen.</summary>
    private bool Place(JsonElement value)
    {
        var corner = value.GetProperty("corner").GetString();
        var at = value.GetProperty("at");
        if (corner == "off" || !Offers(Settings.Corners, corner) || at.GetArrayLength() != 2) return false;
        _settings.ForecastCard = corner!;
        _settings.CardOffset = [Math.Clamp(at[0].GetDouble(), 0, 1), Math.Clamp(at[1].GetDouble(), 0, 1)];
        return true;
    }

    private void Receive(JsonElement message)
    {
        switch (message.GetProperty("type").GetString())
        {
            case "ready":
                _ready = true;
                Push();
                ShowTab(null);
                break;
            case "set":
                var key = message.GetProperty("key").GetString();
                if (!Set(key, message.GetProperty("value"), message))
                {
                    Log.Write("settings window: change refused");
                    break;
                }
                Changed?.Invoke();
                // What was typed is saved, so its field may show the saved value again.
                Done(key);
                // Switched on by hand: find the position at once, which also tells when Windows does not allow it.
                if (key == "followLocation" && _settings.FollowLocation) _ = LocateAsync(following: true);
                break;
            case "likes":
                Like(message.GetProperty("views"));
                Changed?.Invoke();
                break;
            case "search":
                _ = SearchAsync(message.GetProperty("text").GetString());
                break;
            case "pick":
                Pick(message.GetProperty("index").GetInt32());
                break;
            case "checkUpdates":
                _ = CheckAsync();
                break;
            case "installUpdate":
                _ = InstallAsync();
                break;
            case "locate":
                _ = LocateAsync(following: false);
                break;
            case "open":
                Open(message.GetProperty("what").GetString());
                break;
        }
    }

    /// <summary>Takes one setting from the page, if it is one of these and the value is one it can have.</summary>
    private bool Set(string? key, JsonElement value, JsonElement message)
    {
        switch (key)
        {
            case "view":
                var view = value.GetString();
                if (!Views.All.Any(known => known.Id == view)) return false;
                if (!message.TryGetProperty("monitor", out var monitor))
                {
                    _settings.View = view!;
                    _settings.MonitorViews.Clear();
                    return true;
                }
                var name = monitor.GetString();
                if (!Screen.AllScreens.Any(screen => screen.DeviceName == name)) return false;
                _settings.MonitorViews[name!] = view!;
                return true;
            case "favourite":
                var starred = value.GetString();
                if (!Views.All.Any(known => known.Id == starred)) return false;
                if (!_settings.Favourites.Remove(starred!)) _settings.Favourites.Add(starred!);
                return true;
            case "language":
                return One(Texts.Languages, value, id => _settings.Language = id);
            case "timeOfDay":
                var time = value.GetString();
                if (!Offers(Settings.TimesOfDay, time) && !Settings.IsClock(time)) return false;
                _settings.TimeOfDay = time!;
                return true;
            case "rotation":
                return One(Settings.Rotations, value, id => _settings.Rotation = id);
            case "season":
                return One(Settings.Seasons, value, id => _settings.Season = id);
            case "weather":
                return One(WeatherService.Modes, value, id => _settings.Weather = id);
            case "provider":
                return One(WeatherService.Providers, value, id => _settings.Provider = id);
            case "forecastCard":
                return One(Settings.Corners, value, id => (_settings.ForecastCard, _settings.CardOffset) = (id, null));
            case "cardPlace":
                return Place(value);
            case "forecastView":
                return One(Settings.ForecastViews, value, id => _settings.ForecastView = id);
            case "cardSize":
                return Within(60, 140, value, percent => _settings.CardSize = percent);
            case "cardTransparency":
                return Within(0, 100, value, percent => _settings.CardTransparency = percent);
            case "quality":
                return One(Quality.Levels, value, id => _settings.Quality = id);
            case "fps":
                return Within(1, 60, value, fps => _settings.Fps = fps);
            case "renderScale":
                return Within(25, 100, value, percent => _settings.RenderScale = percent / 100.0);
            case "pauseWhenCovered":
                return Within(5, 100, value, percent => _settings.PauseWhenCovered = percent / 100.0);
            case "reports":
                return Switch(value, on => (_settings.Reports, _settings.ReportsTerms) = (on, Reports.Terms));
            case "lowerOnBattery":
                return Switch(value, on => _settings.LowerOnBattery = on);
            case "sunAndMoon":
                return Switch(value, on => _settings.SunAndMoonOnEveryView = on);
            case "iceAtTheView":
                return Switch(value, on => _settings.IceAtTheView = on);
            case "cloudsAtTheView":
                return Switch(value, on => _settings.CloudsAtTheView = on);
            case "reflections":
                return Switch(value, on => _settings.Reflections = on);
            case "precipitation":
                return Switch(value, on => _settings.Precipitation = on);
            case "mist":
                return Switch(value, on => _settings.Mist = on);
            case "lightning":
                return Switch(value, on => _settings.Lightning = on);
            case "birds":
                return Switch(value, on => _settings.Birds = on);
            case "tmep":
                return Switch(value, on => _settings.Tmep = on);
            case "sensorTemperature":
                return Switch(value, on => _settings.SensorTemperature = on);
            case "sensorHumidity":
                return Switch(value, on => _settings.SensorHumidity = on);
            case "sensorPressure":
                return Switch(value, on => _settings.SensorPressure = on);
            case "sensorCo2":
                return Switch(value, on => _settings.SensorCo2 = on);
            case "deer":
                return Switch(value, on => _settings.Deer = on);
            case "movingTrees":
                return Switch(value, on => _settings.MovingTrees = on);
            case "paused":
                return Switch(value, on => _menu.Paused = on);
            case "autostart":
                return Switch(value, on => Autostart.Set(on));
            case "checkForUpdates":
                return Switch(value, on => _settings.CheckForUpdates = on);
            case "warningSource":
                return One(Settings.WarningSources, value, id => _settings.WarningSource = id);
            case "warnings":
                return Switch(value, on => _settings.Warnings = on);
            case "autoUpdate":
                return Switch(value, on => (_settings.AutoUpdate, _settings.AutoUpdateAsked) = (on, true));
            case "coordinates":
                return SetCoordinates(value.GetString());
            case "followLocation":
                return Switch(value, on => _settings.FollowLocation = on);
            case "lookUpPlaceNames":
                return Switch(value, on => _settings.LookUpPlaceNames = on);
            // An empty field leaves a saved key alone; "forget" removes it.
            case "openWeatherMapKey":
                return SecretText(value, hidden => _settings.OpenWeatherMapKey = hidden);
            case "customKey":
                return SecretText(value, hidden => _settings.CustomKey = hidden);
            case "forget":
                switch (value.GetString())
                {
                    case "openWeatherMapKey": _settings.OpenWeatherMapKey = ""; return true;
                    case "customKey": _settings.CustomKey = ""; return true;
                    case "customAddress": _settings.CustomAddress = ""; return true;
                    default: return false;
                }
            case "customAddress":
                var address = value.GetString()!.Trim();
                if (!IsAddress(address)) return RefuseAddress("customAddress");
                _settings.CustomAddress = address;
                return true;
            case "addSensor":
                var sensor = value.GetString()!.Trim();
                if (!IsAddress(sensor)) return RefuseAddress("addSensor");
                if (!_settings.TmepSensors.Contains(sensor)) _settings.TmepSensors = [.. _settings.TmepSensors, sensor];
                return true;
            case "removeSensor":
                // The list may have changed since the page showed it, so the text has to match too.
                if (!value.TryGetInt32(out var index) || index < 0 || index >= _settings.TmepSensors.Count
                    || Masked(_settings.TmepSensors[index]) != message.GetProperty("shown").GetString()) return false;
                _settings.TmepSensors = [.. _settings.TmepSensors.Where((_, i) => i != index)];
                return true;
            default:
                return false;
        }
    }

    private async Task CheckAsync()
    {
        Say("Checking…");
        var asked = await _updates.CheckNowAsync();
        Say(!asked ? "Could not check. See the log." : _updates.Newer is null ? "You have the latest version." : "");
    }

    private async Task InstallAsync()
    {
        Say("Downloading…");
        Say(await _updates.InstallNowAsync() ? "Installing…" : "Could not download the update. See the log.");
    }

    private void Say(string what)
    {
        _updateSaid = what;
        Push();
    }

    // Each a fixed thing to open: the page names it and gives no path or address.
    private void Open(string? what)
    {
        switch (what)
        {
            case "settingsFile": TrayMenu.EditSettings(_settings); break;
            case "log": TrayMenu.Open(Log.FilePath); break;
            case "licences": TrayMenu.OpenLicences(); break;
            case "privacy": TrayMenu.Browse(Texts.Privacy); break;
            case "lastReport": ShowLastReport(); break;
            case "guide": TrayMenu.Browse(Texts.Readme); break;
            case "download" when _updates.Newer is not null: TrayMenu.Browse(_updates.Page); break;
        }
    }

    private void ShowLastReport()
    {
        if (_reports.LastReport is not { } report) return;
        var path = Path.Combine(Settings.Folder, "last-report.json");
        try
        {
            using var parsed = JsonDocument.Parse(report);
            File.WriteAllText(path, JsonSerializer.Serialize(parsed, new JsonSerializerOptions { WriteIndented = true }));
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException or JsonException)
        {
            Log.Write($"reports: {error.GetType().Name}");
            return;
        }
        TrayMenu.Open(path);
    }
}
