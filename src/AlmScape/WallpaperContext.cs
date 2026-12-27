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
    private readonly ToolStripMenuItem _pauseItem = new("Pause") { CheckOnClick = true };
    private readonly PowerWatcher _power = new();
    private readonly WeatherService _weather;
    private CoreWebView2Environment? _environment;
    private bool _locked;
    private LocationDialog? _locationDialog;
    private bool _building;
    private bool _rebuildWanted = true;
    private int _failures;

    public WallpaperContext()
    {
        _weather = new WeatherService(_settings);
        _weather.Changed += SendWeather;
        var menu = new ContextMenuStrip();
        menu.Items.Add(new ToolStripMenuItem($"AlmScape {AppInfo.Version}") { Enabled = false });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(_pauseItem);
        menu.Items.Add(ViewMenu());
        menu.Items.Add(WeatherMenu());
        menu.Items.Add("Location…", null, (_, _) => AskLocation());
        var autostart = new ToolStripMenuItem("Start with Windows") { Checked = Autostart.Enabled };
        autostart.Click += (_, _) => autostart.Checked = Autostart.Set(!autostart.Checked);
        menu.Items.Add(autostart);
        menu.Items.Add("Settings file", null, (_, _) => Open(Settings.FilePath));
        menu.Items.Add("Log", null, (_, _) => Open(Log.FilePath));
        menu.Items.Add("Licences", null, (_, _) => Open(Path.Combine(WebAssets.Folder, "notices.txt")));
        menu.Items.Add("Exit", null, (_, _) => ExitThread());
        _tray = new NotifyIcon { Icon = TrayIcon(), Text = $"AlmScape {AppInfo.Version}", ContextMenuStrip = menu, Visible = true };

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

    private ToolStripMenuItem ViewMenu()
    {
        var menu = new ToolStripMenuItem("View");
        foreach (var (id, name) in Views.All())
        {
            var item = new ToolStripMenuItem(name) { Checked = id == _settings.View };
            item.Click += (_, _) =>
            {
                foreach (ToolStripMenuItem other in menu.DropDownItems) other.Checked = other == item;
                _settings.View = id;
                _settings.Save();
                _failures = 0;
                _rebuildWanted = true;
            };
            menu.DropDownItems.Add(item);
        }
        return menu;
    }

    private ToolStripMenuItem WeatherMenu()
    {
        var menu = new ToolStripMenuItem("Weather");
        foreach (var (id, name) in WeatherService.Modes)
        {
            var item = new ToolStripMenuItem(name) { Checked = id == _settings.Weather };
            item.Click += (_, _) =>
            {
                foreach (ToolStripMenuItem other in menu.DropDownItems) other.Checked = other == item;
                _settings.Weather = id;
                _settings.Save();
                SendWeather();
            };
            menu.DropDownItems.Add(item);
        }
        return menu;
    }

    private void AskLocation()
    {
        if (_locationDialog is not null)
        {
            _locationDialog.Activate();
            return;
        }
        using var dialog = _locationDialog = new LocationDialog(_settings.Latitude, _settings.Longitude);
        var accepted = dialog.ShowDialog() == DialogResult.OK;
        _locationDialog = null;
        if (!accepted) return;

        _settings.Latitude = dialog.Latitude;
        _settings.Longitude = dialog.Longitude;
        _settings.Save();
        _weather.LocationChanged();
        // The renderer gets the location for Sun and Moon when it loads.
        _failures = 0;
        _rebuildWanted = true;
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
        foreach (var (form, _) in _windows)
            form.SetPaused(forced || Visibility.Covered(form.Monitor.WorkingArea, covering) >= _settings.PauseWhenCovered);
    }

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
