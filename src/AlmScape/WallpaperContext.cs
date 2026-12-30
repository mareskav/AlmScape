using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;
using static AlmScape.Native;

namespace AlmScape;

/// <summary>Tray icon, one window per monitor, and the rules for pausing and re-attaching them.</summary>
internal sealed class WallpaperContext : ApplicationContext
{
    private const int Attempts = 5;
    // Following the computer: how often to ask where it is, and how far it must have moved, in metres.
    private static readonly TimeSpan LocateEvery = TimeSpan.FromMinutes(10);
    private const double Moved = 3000;

    private readonly Settings _settings = Settings.Load();
    private readonly List<(WallpaperForm Form, IntPtr Handle)> _windows = [];
    private readonly System.Windows.Forms.Timer _timer = new() { Interval = 500 };
    private readonly NotifyIcon _tray;
    private readonly TrayMenu _menu;
    private readonly PowerWatcher _power = new();
    private readonly WeatherService _weather;
    private readonly UpdateService _updates;
    private readonly ViewFiles _files = new();
    // What each monitor shows: the view before stays while the one chosen is being downloaded.
    private readonly Dictionary<string, string> _shown = [];
    // Shared by the wallpaper and the settings window.
    private Task<CoreWebView2Environment>? _environment;
    private SettingsForm? _settingsForm;
    private bool _locked;
    private readonly TmepService _tmep;
    private readonly ViewWeatherService _viewWeather;
    private Action? _balloonClicked;
    private string? _nameAsked;
    private bool _locating;
    private DateTime _locateAt;
    private bool _building;
    private bool _rebuildWanted = true;
    private int _failures;
    private DateTime _retryAt;
    private DateTime _startedAt;

    /// <summary>Set when the program leaves to let the installer of a new version run.</summary>
    public bool InstallUpdate { get; private set; }

    public UpdateService Updates => _updates;

    public WallpaperContext()
    {
        Texts.Use(_settings);
        _weather = new WeatherService(_settings);
        _tmep = new TmepService(_settings);
        _viewWeather = new ViewWeatherService(_settings);
        _updates = new UpdateService(_settings);
        _updates.Found += () =>
        {
            // One that installs itself needs no word, unless it has already failed to.
            if (!_updates.Wanted)
                Tell(T("AlmScape {0} is available. Click here to download it.", _updates.Newer!),
                    ToolTipIcon.Info, () => TrayMenu.Browse(_updates.Page));
            _settingsForm?.Push();
        };
        _files.Changed += () => _settingsForm?.Push();
        _files.Failed += view => Tell(
            T("Could not download the background {0}. Click here for the log.", T(Views.All.First(known => known.Id == view).Name)),
            ToolTipIcon.Warning, () => TrayMenu.Open(Log.FilePath));
        _menu = new TrayMenu(_settings, _weather, _updates, _files);
        _menu.Changed += SaveChange;
        _menu.SettingsWanted += () => _ = ShowSettingsAsync();
        _menu.ExitWanted += ExitThread;
        _tray = new NotifyIcon { Icon = AppInfo.Icon(SystemInformation.SmallIconSize), ContextMenuStrip = _menu, Visible = true };
        _tray.MouseClick += (_, e) =>
        {
            // The left button too. The method of the right one is private, but it alone closes the menu properly.
            if (e.Button == MouseButtons.Left)
                typeof(NotifyIcon).GetMethod("ShowContextMenu", BindingFlags.Instance | BindingFlags.NonPublic)?.Invoke(_tray, null);
        };
        _tray.BalloonTipClicked += (_, _) => _balloonClicked?.Invoke();
        ShowState();
        _ = NamePlaceAsync();
        if (_settings.FirstRun)
            Tell(T("The menu of this icon has the backgrounds and settings. Click here to set your location."), ToolTipIcon.Info, () => _ = ShowSettingsAsync("place"));
        TellIfBroken();

        SystemEvents.SessionSwitch += OnSessionSwitch;
        SystemEvents.DisplaySettingsChanged += OnDisplayChanged;
        _timer.Tick += (_, _) => Tick();
        _timer.Start();
    }

    private void Tell(string text, ToolTipIcon icon, Action clicked)
    {
        _balloonClicked = clicked;
        _tray.ShowBalloonTip(5000, "AlmScape", text, icon);
    }

    private void TellIfBroken()
    {
        if (_settings.Broken)
            Tell(T("The settings file has a mistake in it and is not used. Click here for the log."), ToolTipIcon.Warning,
                () => TrayMenu.Open(Log.FilePath));
    }

    private void SaveChange()
    {
        _settings.Save();
        SettingsChanged();
    }

    /// <summary>Passes on settings changed in the menu, a window or the file.</summary>
    private void SettingsChanged()
    {
        ShowState();
        _ = NamePlaceAsync();
        _files.Retry();
        // After giving up, any change is a reason to try again.
        if (_windows.Count == 0 && !_building) Rebuild();
        Update();
        _settingsForm?.Push();
    }

    /// <summary>The tooltip: the place, and whether the wallpaper is paused.</summary>
    private void ShowState()
    {
        var tip = $"AlmScape {AppInfo.Version}{(_menu.Paused ? $" {T("(paused)")}" : "")}\n{T(_settings.Place ?? _settings.Coordinates)}";
        _tray.Text = tip.Length > 127 ? tip[..127] : tip;
    }

    /// <summary>Looks up the name of a location that came without one, once.</summary>
    private async Task NamePlaceAsync()
    {
        var coordinates = _settings.Coordinates;
        if (!_settings.LookUpPlaceNames || _settings.PlaceKnown || _nameAsked == coordinates) return;
        _nameAsked = coordinates;
        try
        {
            var name = await Places.NameAsync(_settings.Latitude, _settings.Longitude);
            // The location may have changed while waiting.
            if (coordinates != _settings.Coordinates) return;
            _settings.SetPlace(name ?? "");
            _settings.Save();
            ShowState();
            _settingsForm?.Push();
        }
        // Without an answer the coordinates stay; the next start asks again.
        catch (Exception error)
        {
            Log.Write($"place name: {error.Message}");
        }
    }

    private async Task ShowSettingsAsync(string? tab = null)
    {
        if (_settingsForm is { } open)
        {
            open.ShowTab(tab);
            if (open.WindowState == FormWindowState.Minimized) open.WindowState = FormWindowState.Normal;
            open.Activate();
            return;
        }
        var form = _settingsForm = new SettingsForm(_settings, _menu, _updates, _files);
        form.FormClosed += (_, _) => _settingsForm = null;
        form.Changed += SaveChange;
        form.ShowTab(tab);
        form.Show();
        form.Activate();
        try
        {
            await form.StartAsync(await EnvironmentAsync());
        }
        catch (Exception error)
        {
            // Closed again before it was ready.
            if (form.IsDisposed) return;
            Log.Write($"settings window: {error.Message}");
            form.Close();
            OfferFiles();
        }
    }

    /// <summary>Without WebView2 there is no window; the file and the log are what is left.</summary>
    private void OfferFiles()
    {
        var edit = new TaskDialogCommandLinkButton(T("Edit settings file"));
        var log = new TaskDialogCommandLinkButton(T("Log"));
        var chosen = TaskDialog.ShowDialog(new TaskDialogPage
        {
            Caption = "AlmScape",
            Heading = T("The settings window could not be opened."),
            Icon = TaskDialogIcon.Warning,
            Buttons = { edit, log, TaskDialogButton.Close },
        });
        if (chosen == edit) TrayMenu.EditSettings(_settings);
        if (chosen == log) TrayMenu.Open(Log.FilePath);
    }

    private Task<CoreWebView2Environment> EnvironmentAsync()
    {
        if (_environment is null || _environment.IsFaulted)
            _environment = CoreWebView2Environment.CreateAsync(null,
                Path.Combine(Settings.Folder, "webview2"),
                // Behind the icons Chromium can wrongly decide it is hidden; we decide that ourselves.
                new CoreWebView2EnvironmentOptions("--disable-features=CalculateNativeWinOcclusion"));
        return _environment;
    }

    /// <summary>Moves the location along with the computer.</summary>
    private async Task FollowAsync()
    {
        _locating = true;
        _locateAt = DateTime.UtcNow + LocateEvery;
        var coordinates = _settings.Coordinates;
        try
        {
            if (await Places.CurrentAsync() is not { } found) return;
            // Changed or switched off while waiting.
            if (!_settings.FollowLocation || coordinates != _settings.Coordinates) return;
            var distance = Places.Distance(_settings.Latitude, _settings.Longitude, found.Latitude, found.Longitude);
            // A position that could be off by more than the move says nothing about a move.
            if (distance < Math.Max(Moved, found.Accuracy)) return;
            // About a kilometre is enough for the sky and the weather, and is less to keep about the user.
            _settings.Latitude = Math.Round(found.Latitude, 2);
            _settings.Longitude = Math.Round(found.Longitude, 2);
            _settings.Save();
            Log.Write("location: followed a move");
            SettingsChanged();
        }
        // Location errors have many types; the next round tries again.
        catch (Exception error)
        {
            Log.Write($"location: {error.Message}");
        }
        finally
        {
            _locating = false;
        }
    }

    private void Tick()
    {
        if (_settings.Refresh())
        {
            SettingsChanged();
            TellIfBroken();
        }
        if (!_locked) _updates.Tick();
        // Not while somebody is in the settings window.
        if (!_locked && !_settings.Broken && _settingsForm is null && _updates.Due && _updates.Claim())
        {
            InstallUpdate = true;
            ExitThread();
            return;
        }
        // Not over a file with a mistake in it: only the user's own change may replace that.
        if (!_locked && !_settings.Broken && _settings.Rotate(DateTime.Now)) SaveChange();
        if (!_locked && !_power.DisplayOff && _settings.FollowLocation && !_locating && DateTime.UtcNow >= _locateAt)
            _ = FollowAsync();
        if (_building) return;

        // Explorer restarts destroy our child windows together with their parent.
        if (_windows.Any(w => !IsWindow(w.Handle))) Rebuild();
        else if (_windows.Any(w => w.Form.Failed)) StartFailed("the renderer stopped");
        if (_rebuildWanted)
        {
            if (DateTime.UtcNow >= _retryAt) _ = RebuildAsync();
            return;
        }
        // Running for a while: earlier failures no longer count.
        if (_windows.Count > 0 && DateTime.UtcNow - _startedAt > TimeSpan.FromMinutes(1)) _failures = 0;

        if (!_locked && !_power.DisplayOff)
        {
            _weather.Tick();
            _tmep.Tick();
            _viewWeather.Tick();
        }
        Update();
    }

    /// <summary>Tells each window what to show; those that already do are left alone.</summary>
    private void Update()
    {
        var forced = _menu.Paused || _locked || _power.DisplayOff;
        var covering = forced ? [] : Visibility.CoveringWindows();
        var options = Quality.Message(_settings);
        var weather = _weather.Message;
        foreach (var (form, _) in _windows)
        {
            form.Set("options", options);
            form.Set("weather", weather);
            var view = ViewOn(form.Monitor.DeviceName);
            form.Set("scene", JsonSerializer.Serialize(new
            {
                view,
                latitude = _settings.Latitude,
                longitude = _settings.Longitude,
                daytime = _settings.TimeOfDay,
                season = _settings.Season,
                lakeTemperature = _viewWeather.LakeTemperature(view),
                viewWeather = _viewWeather.Sky(view),
            }));
            form.Set("card", Card(form.Monitor));
            var paused = forced || Visibility.Covered(form.Monitor.WorkingArea, covering) >= _settings.PauseWhenCovered;
            form.Set("paused", paused ? "true" : "false");
        }
    }

    /// <summary>The view chosen for the monitor, once its pictures are there.</summary>
    private string ViewOn(string monitor)
    {
        var chosen = _settings.ViewFor(monitor);
        _files.Want(chosen);
        if (_files.Usable(chosen)) return _shown[monitor] = chosen;
        return _shown.GetValueOrDefault(monitor, ViewFiles.BuiltIn);
    }

    /// <summary>The forecast card, on the main monitor only.</summary>
    private string Card(Screen monitor)
    {
        var (bounds, free) = (monitor.Bounds, monitor.WorkingArea);
        var corner = monitor.Primary ? _settings.ForecastCard : "off";
        var card = new JsonObject
        {
            ["corner"] = corner,
            ["place"] = T(_settings.Place ?? ""),
            ["language"] = Language,
            ["layout"] = _settings.ForecastView,
            ["transparency"] = _settings.CardTransparency,
            ["size"] = _settings.CardSize,
            // What the taskbar takes.
            ["inset"] = new JsonObject
            {
                ["top"] = free.Top - bounds.Top,
                ["right"] = bounds.Right - free.Right,
                ["bottom"] = bounds.Bottom - free.Bottom,
                ["left"] = free.Left - bounds.Left,
            },
            ["sensors"] = _tmep.Readings,
            ["shows"] = new JsonObject
            {
                ["temperature"] = _settings.SensorTemperature,
                ["humidity"] = _settings.SensorHumidity,
                ["pressure"] = _settings.SensorPressure,
                ["co2"] = _settings.SensorCo2,
            },
        }.ToJsonString();
        // Put in as text: taking the whole answer apart twice a second would be a waste.
        return $"{card[..^1]},\"forecast\":{(corner == "off" ? "null" : _weather.Forecast)}}}";
    }

    /// <summary>Makes the windows anew at the next tick.</summary>
    private void Rebuild()
    {
        _failures = 0;
        _retryAt = default;
        _rebuildWanted = true;
    }

    private async Task RebuildAsync()
    {
        _building = true;
        try
        {
            CloseWindows();
            if (FindWindow("Progman", null) == IntPtr.Zero) return; // Explorer is not back yet.
            // Before the first await: whoever asks from now on gets another round.
            _rebuildWanted = false;

            var environment = await EnvironmentAsync();

            foreach (var screen in Screen.AllScreens)
            {
                var form = new WallpaperForm(screen);
                var handle = form.Handle;
                _windows.Add((form, handle));
                // Never show a window that could cover the icons.
                if (!DesktopLayer.Attach(handle, screen.Bounds))
                    throw new InvalidOperationException("could not attach behind the desktop icons");
                Update();
                form.Show();
                await form.StartAsync(environment);
            }
            _startedAt = DateTime.UtcNow;
            _settingsForm?.Push(); // the monitors may be others
        }
        catch (Exception error)
        {
            StartFailed(error.Message);
        }
        finally
        {
            _building = false;
        }
    }

    /// <summary>Tries again a little later, because at logon Explorer may not be ready, but not for ever.</summary>
    private void StartFailed(string reason)
    {
        Log.Write($"start failed: {reason}");
        CloseWindows();
        _environment = null; // Its browser process may be what failed.
        _failures++;
        _retryAt = DateTime.UtcNow + TimeSpan.FromSeconds(2 * _failures);
        _rebuildWanted = _failures < Attempts;
        if (!_rebuildWanted)
            Tell(T("Could not start the wallpaper. Click here for the log."), ToolTipIcon.Error, () => TrayMenu.Open(Log.FilePath));
    }

    private void CloseWindows()
    {
        foreach (var (form, _) in _windows) form.Dispose();
        _windows.Clear();
    }

    private void OnSessionSwitch(object sender, SessionSwitchEventArgs e)
    {
        if (e.Reason == SessionSwitchReason.SessionLock) _locked = true;
        if (e.Reason == SessionSwitchReason.SessionUnlock) _locked = false;
    }

    private void OnDisplayChanged(object? sender, EventArgs e) => Rebuild();

    protected override void ExitThreadCore()
    {
        _timer.Stop();
        SystemEvents.SessionSwitch -= OnSessionSwitch;
        SystemEvents.DisplaySettingsChanged -= OnDisplayChanged;
        _settingsForm?.Close();
        CloseWindows();
        _power.Dispose();
        _tray.Visible = false;
        _tray.Dispose();
        _menu.Dispose();
        Log.Write("exit");
        base.ExitThreadCore();
    }
}
