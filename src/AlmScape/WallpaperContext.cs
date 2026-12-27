using System.Diagnostics;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;
using static AlmScape.Native;

namespace AlmScape;

/// <summary>Tray icon, one window per monitor, and the rules for pausing and re-attaching them.</summary>
internal sealed class WallpaperContext : ApplicationContext
{
    private readonly Settings _settings = Settings.Load();
    private readonly List<(WallpaperForm Form, IntPtr Handle)> _windows = [];
    private readonly System.Windows.Forms.Timer _timer = new() { Interval = 500 };
    private readonly NotifyIcon _tray;
    private readonly ToolStripMenuItem _locationItem = new();
    private readonly ToolStripMenuItem _pauseItem = new("Pause") { CheckOnClick = true };
    private readonly PowerWatcher _power = new();
    private readonly WeatherService _weather;
    private CoreWebView2Environment? _environment;
    private bool _locked;
    private LocationDialog? _locationDialog;
    private bool _building;
    private bool _rebuildWanted = true;
    private int _failures;

    private static readonly (string Id, string Name)[] TimesOfDay =
    [
        ("auto", "By the clock"), ("dawn", "Dawn"), ("morning", "Morning"), ("noon", "Noon"),
        ("afternoon", "Afternoon"), ("sunset", "Sunset"), ("night", "Night"),
    ];

    private static readonly (string Id, string Name)[] Seasons =
    [
        ("auto", "By date"), ("spring", "Spring"), ("summer", "Summer"), ("autumn", "Autumn"), ("winter", "Winter"),
    ];

    public WallpaperContext()
    {
        _weather = new WeatherService(_settings);
        _weather.Changed += SendWeather;
        var menu = new ContextMenuStrip();
        menu.Items.Add(new ToolStripMenuItem($"AlmScape {AppInfo.Version}") { Enabled = false });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(_pauseItem);
        menu.Items.Add(ViewMenu());
        menu.Items.Add(Choice("Time of day", TimesOfDay, _settings.TimeOfDay, id =>
        {
            _settings.TimeOfDay = id;
            Reload();
        }));
        menu.Items.Add(Choice("Season", Seasons, _settings.Season, id =>
        {
            _settings.Season = id;
            Reload();
        }));
        menu.Items.Add(Choice("Weather", WeatherService.Modes, _settings.Weather, id =>
        {
            _settings.Weather = id;
            _settings.Save();
            SendWeather();
        }));
        menu.Items.Add(Choice("Quality", Quality.Levels, _settings.Quality, id =>
        {
            _settings.Quality = id;
            _settings.Save();
        }));
        var effects = new ToolStripMenuItem("Effects");
        effects.DropDownItems.AddRange(
        [
            Toggle("Water reflections", _settings.Reflections, on => _settings.Reflections = on),
            Toggle("Rain and snow", _settings.Precipitation, on => _settings.Precipitation = on),
            Toggle("Mist", _settings.Mist, on => _settings.Mist = on),
            Toggle("Lightning", _settings.Lightning, on => _settings.Lightning = on),
        ]);
        menu.Items.Add(effects);
        menu.Items.Add(Toggle("Lower quality on battery", _settings.LowerOnBattery, on => _settings.LowerOnBattery = on));
        _locationItem.Click += (_, _) => AskLocation();
        menu.Items.Add(_locationItem);
        var autostart = new ToolStripMenuItem("Start with Windows") { Checked = Autostart.Enabled };
        autostart.Click += (_, _) => autostart.Checked = Autostart.Set(!autostart.Checked);
        menu.Items.Add(autostart);
        menu.Items.Add("Settings file", null, (_, _) => Open(Settings.FilePath));
        menu.Items.Add("Log", null, (_, _) => Open(Log.FilePath));
        menu.Items.Add("Licences", null, (_, _) => Open(Path.Combine(WebAssets.Folder, "notices.txt")));
        menu.Items.Add("Exit", null, (_, _) => ExitThread());
        _tray = new NotifyIcon { Icon = TrayIcon(), Text = $"AlmScape {AppInfo.Version}", ContextMenuStrip = menu, Visible = true };
        ShowPlace();
        _ = NamePlaceAsync();

        SystemEvents.SessionSwitch += OnSessionSwitch;
        SystemEvents.DisplaySettingsChanged += OnDisplayChanged;
        _timer.Tick += (_, _) => Tick();
        _timer.Start();
    }

    private static Icon TrayIcon()
    {
        using var stream = typeof(WallpaperContext).Assembly.GetManifestResourceStream("app.ico")!;
        return new Icon(stream, SystemInformation.SmallIconSize);
    }

    /// <summary>A submenu with one of its items ticked.</summary>
    private static ToolStripMenuItem Choice(string title, IEnumerable<(string Id, string Name)> choices,
        string current, Action<string> chosen)
    {
        var menu = new ToolStripMenuItem(title);
        var items = new List<ToolStripMenuItem>();
        foreach (var (id, name) in choices)
        {
            var item = new ToolStripMenuItem(name) { Checked = id == current };
            items.Add(item);
            item.Click += (_, _) =>
            {
                foreach (var other in items) other.Checked = other == item;
                chosen(id);
            };
            menu.DropDownItems.Add(item);
        }
        return menu;
    }

    /// <summary>A ticked or unticked item; the next tick passes the change on.</summary>
    private ToolStripMenuItem Toggle(string title, bool on, Action<bool> changed)
    {
        var item = new ToolStripMenuItem(title) { Checked = on, CheckOnClick = true };
        item.CheckedChanged += (_, _) =>
        {
            changed(item.Checked);
            _settings.Save();
        };
        return item;
    }

    /// <summary>The view of all monitors and, with more than one, of each of them.</summary>
    private ToolStripMenuItem ViewMenu()
    {
        var menu = new ToolStripMenuItem("View");
        // Built when opened: monitors come and go.
        void Fill()
        {
            menu.DropDownItems.Clear();
            var all = Choice("", Views.All(), _settings.MonitorViews.Count == 0 ? _settings.View : "", id =>
            {
                _settings.View = id;
                _settings.MonitorViews.Clear();
                Reload();
            });
            menu.DropDownItems.AddRange(all.DropDownItems.Cast<ToolStripItem>().ToArray());
            var screens = Screen.AllScreens;
            if (screens.Length < 2) return;
            menu.DropDownItems.Add(new ToolStripSeparator());
            for (var i = 0; i < screens.Length; i++)
            {
                var monitor = screens[i].DeviceName;
                var title = $"Monitor {i + 1} ({screens[i].Bounds.Width} × {screens[i].Bounds.Height})";
                menu.DropDownItems.Add(Choice(title, Views.All(), _settings.ViewFor(monitor), id =>
                {
                    _settings.MonitorViews[monitor] = id;
                    Reload();
                }));
            }
        }
        Fill();
        menu.DropDownOpening += (_, _) => Fill();
        return menu;
    }

    /// <summary>Saves a change that the renderer only takes when it loads.</summary>
    private void Reload()
    {
        _settings.Save();
        _failures = 0;
        _rebuildWanted = true;
    }

    /// <summary>The place in the tray menu and tooltip; coordinates while it has no name.</summary>
    private void ShowPlace()
    {
        var place = _settings.Place ?? _settings.Coordinates;
        _locationItem.Text = $"Location: {place.Replace("&", "&&")}…";
        var tip = $"AlmScape {AppInfo.Version}\n{place}";
        _tray.Text = tip.Length > 127 ? tip[..127] : tip;
    }

    private async Task NamePlaceAsync()
    {
        if (_settings.Place is not null) return;
        var (latitude, longitude) = (_settings.Latitude, _settings.Longitude);
        try
        {
            var name = await Places.NameAsync(latitude, longitude);
            // The location may have changed while waiting.
            if (name is null || (latitude, longitude) != (_settings.Latitude, _settings.Longitude)) return;
            _settings.SetPlace(name);
            _settings.Save();
            ShowPlace();
        }
        // Without a name the coordinates stay; the next start asks again.
        catch (Exception error)
        {
            Log.Write($"place name: {error.Message}");
        }
    }

    private void AskLocation()
    {
        if (_locationDialog is not null)
        {
            _locationDialog.Activate();
            return;
        }
        using var dialog = _locationDialog = new LocationDialog(_settings.Latitude, _settings.Longitude, _settings.Place);
        var accepted = dialog.ShowDialog() == DialogResult.OK;
        _locationDialog = null;
        if (!accepted) return;

        _settings.Latitude = dialog.Latitude;
        _settings.Longitude = dialog.Longitude;
        if (dialog.PlaceName is { } name) _settings.SetPlace(name);
        _weather.LocationChanged();
        Reload();
        ShowPlace();
        _ = NamePlaceAsync();
    }

    private void SendWeather()
    {
        var message = _weather.Message;
        foreach (var (form, _) in _windows) form.SetWeather(message);
    }

    private void Tick()
    {
        if (_building) return;

        // Explorer restarts destroy our child windows together with their parent.
        if (_windows.Any(w => !IsWindow(w.Handle))) _rebuildWanted = true;
        if (_rebuildWanted)
        {
            _ = RebuildAsync();
            return;
        }

        if (!_locked && !_power.DisplayOff) _weather.Tick();
        var forced = _pauseItem.Checked || _locked || _power.DisplayOff;
        var covering = forced ? [] : Visibility.CoveringWindows();
        var options = Options();
        foreach (var (form, _) in _windows)
        {
            form.SetOptions(options);
            form.SetPaused(forced || Visibility.Covered(form.Monitor.WorkingArea, covering) >= _settings.PauseWhenCovered);
        }
    }

    private string Options() =>
        Quality.Message(_settings, SystemInformation.PowerStatus.PowerLineStatus == PowerLineStatus.Offline);

    private async Task RebuildAsync()
    {
        _building = true;
        try
        {
            CloseWindows();
            if (FindWindow("Progman", null) == IntPtr.Zero) return; // Explorer is not back yet.

            _environment ??= await CoreWebView2Environment.CreateAsync(null,
                Path.Combine(Settings.Folder, "webview2"),
                // Behind the icons Chromium can wrongly decide it is hidden; we decide that ourselves.
                new CoreWebView2EnvironmentOptions("--disable-features=CalculateNativeWinOcclusion"));

            foreach (var screen in Screen.AllScreens)
            {
                var form = new WallpaperForm(screen, _settings);
                var handle = form.Handle;
                _windows.Add((form, handle));
                // Never show a window that could cover the icons.
                if (!DesktopLayer.Attach(handle, screen.Bounds))
                    throw new InvalidOperationException("could not attach behind the desktop icons");
                form.SetWeather(_weather.Message);
                form.SetOptions(Options());
                form.Show();
                await form.StartAsync(_environment);
            }
            _rebuildWanted = false;
            _failures = 0;
        }
        catch (Exception error)
        {
            Log.Write($"start failed: {error.Message}");
            CloseWindows();
            if (++_failures >= 5)
            {
                _tray.ShowBalloonTip(5000, "AlmScape", "Could not start the wallpaper, see the log.", ToolTipIcon.Error);
                _rebuildWanted = false;
            }
        }
        finally
        {
            _building = false;
        }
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

    private void OnDisplayChanged(object? sender, EventArgs e)
    {
        _failures = 0;
        _rebuildWanted = true;
    }

    private static void Open(string path)
    {
        if (File.Exists(path)) Process.Start(new ProcessStartInfo("notepad.exe", $"\"{path}\""));
    }

    protected override void ExitThreadCore()
    {
        _timer.Stop();
        SystemEvents.SessionSwitch -= OnSessionSwitch;
        SystemEvents.DisplaySettingsChanged -= OnDisplayChanged;
        CloseWindows();
        _power.Dispose();
        _tray.Visible = false;
        _tray.Dispose();
        Log.Write("exit");
        base.ExitThreadCore();
    }
}
