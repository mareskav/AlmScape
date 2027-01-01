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
    private readonly WarningService _warnings;
    private readonly ViewFiles _files = new();
    private readonly Reports _reports;
    private bool _asking;
    private bool _exiting;
    // What each monitor shows: the view before stays while the one chosen is being downloaded.
    private readonly Dictionary<string, string> _shown = [];
    // Shared by the wallpaper and the settings window.
    private Task<CoreWebView2Environment>? _environment;
    private SettingsForm? _settingsForm;
    private CardMover? _mover;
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
        _warnings = new WarningService(_settings);
        _reports = Reports.Current = new Reports(_settings, Settings.Folder, Reports.BuiltInUrl);
        _reports.Started();
        // Windows shutting down or signing out is an ordinary end.
        SystemEvents.SessionEnding += OnSessionEnding;
        _updates.Found += () =>
        {
            // One that installs itself needs no word, unless it has already failed to.
            if (!_updates.Wanted)
                Tell(T("A new version {0} of the AlmScape background is available. Click here to download it.", _updates.Newer!),
                    ToolTipIcon.Info, () => TrayMenu.Browse(_updates.Page));
            _settingsForm?.Push();
        };
        _warnings.Changed += () => _settingsForm?.Push();
        _warnings.Found += (source, place, warnings, page) => Tell(
            T("{0} warning for {1}: {2}", source, place, WarningService.Describe(warnings)),
            ToolTipIcon.Warning, () => TrayMenu.Browse(page));
        _files.Changed += () => _settingsForm?.Push();
        _files.Failed += view => Tell(
            T("AlmScape could not download the background {0}. Click here for the log.", T(Views.All.First(known => known.Id == view).Name)),
            ToolTipIcon.Warning, () => TrayMenu.Open(Log.FilePath));
        _menu = new TrayMenu(_settings, _weather, _updates, _files);
        _menu.Changed += SaveChange;
        _menu.SettingsWanted += () => _ = ShowSettingsAsync();
        _menu.ExitWanted += ExitThread;
        _menu.CardMoveWanted += () => _ = MoveCardAsync();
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
        {
            Tell(T("The menu of this icon has the backgrounds and settings. Click here to set your location."), ToolTipIcon.Info, () => _ = ShowSettingsAsync("place"));
            _ = ShowSettingsAsync("guide");
        }
        TellIfUpdated();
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

    // A new version may have new pictures to download and a renderer to compile: the screen stays black meanwhile.
    private void TellIfUpdated()
    {
        if (_settings.Broken || _settings.LastVersion == AppInfo.Version) return;
        if (!_settings.FirstRun)
            Tell(T("The AlmScape background has been updated to version {0}. Loading it may take a while.", AppInfo.Version),
                ToolTipIcon.Info, () => { });
        _settings.LastVersion = AppInfo.Version;
        _settings.Save();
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
        var form = _settingsForm = new SettingsForm(_settings, _menu, _updates, _warnings, _files, _reports);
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
        // Not while somebody is in the settings window, unless they asked for it there.
        if (!_locked && !_settings.Broken && !_asking && (_settingsForm is null || _updates.Requested)
            && _updates.Due && _updates.Claim())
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
            _warnings.Tick();
        }
        Update();
        Report();
        AskQuestions();
    }

    /// <summary>Tells the reports what is being drawn.</summary>
    private void Report()
    {
        var drawing = _windows.Where(w => !w.Form.Paused).Select(w => _shown.GetValueOrDefault(w.Form.Monitor.DeviceName, ViewFiles.BuiltIn)).ToArray();
        var view = drawing.Distinct().ToArray() switch { [] => null, [var one] => one, _ => "mixed" };
        // The settings window shares WebView2's processes, so their load then says nothing of the wallpaper.
        var measurable = _settingsForm is null && _environment is { IsCompletedSuccessfully: true };
        _reports.Tick(view, Quality.Chosen(_settings).Fps, Quality.OnBattery, measurable ? Processes : null);
    }

    /// <summary>The program's own process and those of WebView2.</summary>
    private IEnumerable<int> Processes() =>
        _environment!.Result.GetProcessInfos().Select(process => process.ProcessId).Append(Environment.ProcessId);

    /// <summary>Asks what has to be asked once: after the wallpaper has run a minute, or has given up, and only when
    /// somebody can see the question.</summary>
    private void AskQuestions()
    {
        // A copy that can install updates does so unless told otherwise, so it says it and lets that be changed.
        var updates = UpdateService.CanInstall && _settings is { CheckForUpdates: true, AutoUpdate: true, AutoUpdateAsked: false };
        if ((!updates && !_reports.Unanswered) || _asking || _locked || _power.DisplayOff || _settingsForm is not null) return;
        // Saving the answer would write over a file with a mistake in it.
        if (_settings.Broken) return;
        var ran = _windows.Count > 0 && !_windows.All(w => w.Form.Paused) && DateTime.UtcNow - _startedAt > TimeSpan.FromMinutes(1);
        if (!ran && !(_windows.Count == 0 && !_rebuildWanted)) return;
        _asking = true;
        if (updates) AskAboutUpdates();
        if (!_exiting && _reports.Unanswered) AskAboutReports();
        _asking = false;
    }

    private void AskAboutUpdates()
    {
        var install = new TaskDialogButton(T("Install automatically"));
        var tell = new TaskDialogButton(T("Only tell me"));
        var chosen = TaskDialog.ShowDialog(new TaskDialogPage
        {
            Caption = "AlmScape",
            Heading = T("Install new versions automatically?"),
            Text = T("AlmScape downloads a new version and restarts the wallpaper. Otherwise it only tells you that one is available.")
                + "\n\n" + T("You can change this in Settings, under Program."),
            Buttons = { install, tell },
            DefaultButton = install,
            AllowCancel = true,
        });
        // The program was told to end with the question open, which is no answer to it.
        if (_exiting) return;
        // Closing the question leaves things as they were.
        if (chosen == tell) _settings.AutoUpdate = false;
        _settings.AutoUpdateAsked = true;
        SaveChange();
    }

    private void AskAboutReports()
    {
        var send = new TaskDialogButton(T("Send"));
        var keep = new TaskDialogButton(T("Don't send"));
        var chosen = TaskDialog.ShowDialog(new TaskDialogPage
        {
            Caption = "AlmScape",
            Heading = T("Help improve AlmScape?"),
            Text = T("Once a day AlmScape would send its version, your Windows, graphics card and screen, the background and how well it runs, and a short note when it fails. No name, no location, no identifier.")
                + "\n\n" + $"<a href=\"privacy\">{T("What is sent")}</a>"
                + "\n\n" + T("You can change this in Settings, under Program."),
            EnableLinks = true,
            Buttons = { send, keep },
            DefaultButton = keep,
            AllowCancel = true,
        }.OnLink(() => TrayMenu.Browse(Texts.Privacy)));
        // The program was told to end with the question open, which is no answer to it.
        if (_exiting) return;
        _settings.Reports = chosen == send;
        _settings.ReportsTerms = Reports.Terms;
        SaveChange();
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
            ["at"] = _settings.CardOffset is { } at ? new JsonArray(at[0], at[1]) : null,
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
            ["warnings"] = _warnings.OnCard(DateTimeOffset.Now),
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

    /// <summary>Lets the card be dragged. What is not confirmed is put back.</summary>
    private async Task MoveCardAsync()
    {
        if (_mover is not null)
        {
            _mover.Activate();
            return;
        }
        var window = _windows.Select(entry => entry.Form).FirstOrDefault(form => form.Monitor.Primary);
        if (window is null || await window.CardAsync() is not { } card || _mover is not null) return;

        var before = (_settings.ForecastCard, _settings.CardOffset);
        _mover = new CardMover(window.Monitor, card);
        _mover.Moved += (corner, offset) =>
        {
            (_settings.ForecastCard, _settings.CardOffset) = (corner, offset);
            window.Set("card", Card(window.Monitor));
        };
        _mover.FormClosed += (sender, _) =>
        {
            _mover = null;
            if (((Form)sender!).DialogResult != DialogResult.OK) (_settings.ForecastCard, _settings.CardOffset) = before;
            SaveChange();
        };
        _mover.Show();
        _mover.Activate();
    }

    /// <summary>Makes the windows anew at the next tick.</summary>
    private void Rebuild()
    {
        // The screens may be others.
        _mover?.Close();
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
                form.Said += _reports.Renderer;
                form.Died += (kind, code, reason) => _reports.Crash("renderer", kind, code, reason);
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
            Tell(T("Could not start the AlmScape background. Click here for the log."), ToolTipIcon.Error, () => TrayMenu.Open(Log.FilePath));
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

    private void OnSessionEnding(object sender, SessionEndingEventArgs e) => _reports.Ended();

    protected override void ExitThreadCore()
    {
        _exiting = true;
        _timer.Stop();
        SystemEvents.SessionSwitch -= OnSessionSwitch;
        SystemEvents.DisplaySettingsChanged -= OnDisplayChanged;
        SystemEvents.SessionEnding -= OnSessionEnding;
        _settingsForm?.Close();
        CloseWindows();
        _power.Dispose();
        _tray.Visible = false;
        _tray.Dispose();
        _menu.Dispose();
        _reports.Ended();
        Log.Write("exit");
        base.ExitThreadCore();
    }
}

internal static class TaskDialogPages
{
    /// <summary>One action for the links of a page.</summary>
    public static TaskDialogPage OnLink(this TaskDialogPage page, Action clicked)
    {
        page.LinkClicked += (_, _) => clicked();
        return page;
    }
}
