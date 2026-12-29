using System.Diagnostics;

namespace AlmScape;

/// <summary>The tray menu. It is filled each time it opens, so it always shows the current state.</summary>
internal sealed class TrayMenu : ContextMenuStrip
{
    private readonly Settings _settings;
    private readonly WeatherService _weather;
    private readonly UpdateService _updates;

    /// <summary>Set here and in the settings window; not kept in the file.</summary>
    [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
    public bool Paused { get; set; }

    /// <summary>A setting or Paused has changed.</summary>
    public event Action? Changed;
    public event Action? SettingsWanted;
    public event Action? LocationWanted;
    public event Action? SensorsWanted;
    public event Action? SourceWanted;
    public event Action? ExitWanted;

    /// <summary>The dialog for a key or an own source, which the settings window has no fields for yet.</summary>
    public void AskSource() => SourceWanted?.Invoke();

    public TrayMenu(Settings settings, WeatherService weather, UpdateService updates)
    {
        (_settings, _weather, _updates) = (settings, weather, updates);
        Fill();
        Opening += (_, _) => Fill();
    }

    private void Fill()
    {
        SuspendLayout();
        var old = Items.Cast<ToolStripItem>().ToArray();
        Items.Clear();
        foreach (var item in old) item.Dispose();

        Items.Add(new ToolStripMenuItem($"AlmScape {AppInfo.Version}") { Enabled = false });
        if (_updates.Newer is { } newer) Items.Add(Command(T("Download AlmScape {0}…", newer), () => Browse(_updates.Page)));
        Items.Add(Command("Settings…", () => SettingsWanted?.Invoke()));
        Items.Add(new ToolStripSeparator());
        // What the picture shows.
        Items.Add(ViewMenu());
        Items.Add(Command(T("Location: {0}…", T(_settings.Place ?? _settings.Coordinates).Replace("&", "&&")), () => LocationWanted?.Invoke()));
        Items.Add(TimeMenu());
        Items.Add(Choice("Season", Settings.Seasons, _settings.Season, id => _settings.Season = id));
        var weather = Choice("Weather", WeatherService.Modes, _settings.Weather, id => _settings.Weather = id);
        if (_settings.Weather == "live") if (!_weather.HasReport) weather.Text = T("Weather: Live (no report yet)");
        Items.Add(weather);
        var source = Choice("Weather source", WeatherService.Providers, _settings.Provider, id =>
        {
            _settings.Provider = id;
            // These two need something typed in first.
            if ((id == "openweathermap" && _settings.OpenWeatherMapKey.Length == 0)
                || (id == "custom" && _settings.CustomAddress.Length == 0))
                SourceWanted?.Invoke();
        });
        source.DropDownItems.Add(new ToolStripSeparator());
        source.DropDownItems.Add(Command("Key and own source…", () => SourceWanted?.Invoke()));
        Items.Add(source);
        Items.Add(Choice("Forecast card", Settings.Corners, _settings.ForecastCard, id => _settings.ForecastCard = id));
        Items.Add(Choice("Forecast on the card", Settings.ForecastViews, _settings.ForecastView, id => _settings.ForecastView = id));
        Items.Add(TransparencyMenu());
        Items.Add(Command("TMEP sensors on the card…", () => SensorsWanted?.Invoke()));
        Items.Add(new ToolStripSeparator());
        // How it is drawn.
        Items.Add(QualityMenu());
        Items.Add(EffectsMenu());
        Items.Add(new ToolStripSeparator());
        // The program.
        Items.Add(Toggle("Pause", Paused, on => Paused = on));
        var autostart = new ToolStripMenuItem(T("Start with Windows")) { Checked = Autostart.Enabled };
        autostart.Click += (_, _) =>
        {
            Autostart.Set(!autostart.Checked);
            Changed?.Invoke(); // for the settings window
        };
        Items.Add(autostart);
        var more = new ToolStripMenuItem(T("More"));
        more.DropDownItems.AddRange(
        [
            Choice("Language", Languages, _settings.Language, id => _settings.Language = id),
            Toggle("Look up place names", _settings.LookUpPlaceNames, on => _settings.LookUpPlaceNames = on),
            Toggle("Check for updates", _settings.CheckForUpdates, on => _settings.CheckForUpdates = on),
            Command("Edit settings file", () => EditSettings(_settings)),
            Command("Log", () => Open(Log.FilePath)),
            Command("Licences", OpenLicences),
        ]);
        Items.Add(more);
        Items.Add(new ToolStripSeparator());
        Items.Add(Command("Exit", () => ExitWanted?.Invoke()));
        ResumeLayout();
    }

    private static ToolStripMenuItem Command(string title, Action action) => new(T(title), null, (_, _) => action());

    /// <summary>A submenu with one of its items ticked, and named in the title.</summary>
    private ToolStripMenuItem Choice(string title, IEnumerable<(string Id, string Name)> choices, string? current, Action<string> chosen)
    {
        var menu = new ToolStripMenuItem(T(title));
        foreach (var (id, name) in choices)
        {
            menu.DropDownItems.Add(new ToolStripMenuItem(T(name), null, (_, _) =>
            {
                chosen(id);
                Changed?.Invoke();
            }) { Checked = id == current });
            if (id == current) menu.Text = $"{T(title)}: {T(name)}";
        }
        return menu;
    }

    private ToolStripMenuItem Toggle(string title, bool on, Action<bool> changed)
    {
        var item = new ToolStripMenuItem(T(title)) { Checked = on, CheckOnClick = true };
        item.CheckedChanged += (_, _) =>
        {
            changed(item.Checked);
            Changed?.Invoke();
        };
        return item;
    }

    /// <summary>The view of all monitors and, with more than one, of each of them.</summary>
    private ToolStripMenuItem ViewMenu()
    {
        var screens = Screen.AllScreens;
        var shown = screens.Select(screen => _settings.ViewFor(screen.DeviceName)).Distinct().ToArray();
        var menu = Choice("View", Views.All, shown.Length == 1 ? shown[0] : null, id =>
        {
            _settings.View = id;
            _settings.MonitorViews.Clear();
        });
        if (screens.Length < 2) return menu;

        if (shown.Length > 1) menu.Text = T("View: different on each monitor");
        menu.DropDownItems.Insert(0, new ToolStripMenuItem(T("All monitors")) { Enabled = false });
        menu.DropDownItems.Add(new ToolStripSeparator());
        for (var i = 0; i < screens.Length; i++)
        {
            var screen = screens[i];
            var title = screen.Primary
                ? T("Monitor {0} ({1} × {2}, main)", i + 1, screen.Bounds.Width, screen.Bounds.Height)
                : T("Monitor {0} ({1} × {2})", i + 1, screen.Bounds.Width, screen.Bounds.Height);
            menu.DropDownItems.Add(Choice(title, Views.All, _settings.ViewFor(screen.DeviceName),
                id => _settings.MonitorViews[screen.DeviceName] = id));
        }
        return menu;
    }

    private ToolStripMenuItem TimeMenu()
    {
        var menu = Choice("Time of day", Settings.TimesOfDay, _settings.TimeOfDay, id => _settings.TimeOfDay = id);
        var hours = Enumerable.Range(0, 24).Select(hour => $"{hour:00}:00").Select(time => (time, time));
        var clock = Choice("Clock time", hours, _settings.TimeOfDay, id => _settings.TimeOfDay = id);
        if (Settings.IsClock(_settings.TimeOfDay))
        {
            clock.Text = $"{T("Clock time")}: {_settings.TimeOfDay}";
            clock.Checked = true;
            menu.Text = $"{T("Time of day")}: {_settings.TimeOfDay}";
        }
        menu.DropDownItems.Add(new ToolStripSeparator());
        menu.DropDownItems.Add(clock);
        return menu;
    }

    /// <summary>A slider in steps of 5 %, the card following it as it moves.</summary>
    private ToolStripMenuItem TransparencyMenu()
    {
        const int Step = 5;
        var menu = new ToolStripMenuItem();
        void Name() => menu.Text = $"{T("Card transparency")}: {_settings.CardTransparency} %";
        Name();
        var slider = new TrackBar
        {
            AutoSize = false, Maximum = 100 / Step, TickFrequency = 2, LargeChange = 2,
            Value = _settings.CardTransparency / Step, BackColor = SystemColors.Window,
        };
        slider.ValueChanged += (_, _) =>
        {
            _settings.CardTransparency = slider.Value * Step;
            Name();
            Changed?.Invoke();
        };
        menu.DropDownItems.Add(new ToolStripControlHost(slider) { AutoSize = false, Size = LogicalToDeviceUnits(new Size(200, 36)) });
        return menu;
    }

    private ToolStripMenuItem QualityMenu()
    {
        var menu = Choice("Quality", Quality.Levels, _settings.Quality, id => _settings.Quality = id);
        if (_settings.LowerOnBattery && Quality.OnBattery) menu.Text = T("Quality: Low (on battery)");
        menu.DropDownItems.Add(new ToolStripSeparator());
        menu.DropDownItems.Add(Toggle("Low while on battery", _settings.LowerOnBattery, on => _settings.LowerOnBattery = on));
        return menu;
    }

    private ToolStripMenuItem EffectsMenu()
    {
        var menu = new ToolStripMenuItem(T("Effects"));
        // Stays open, to switch several at once.
        menu.DropDown.Closing += (_, e) => e.Cancel = e.CloseReason == ToolStripDropDownCloseReason.ItemClicked;
        menu.DropDownItems.AddRange(
        [
            Toggle("Water reflections", _settings.Reflections, on => _settings.Reflections = on),
            Toggle("Rain and snow", _settings.Precipitation, on => _settings.Precipitation = on),
            Toggle("Mist", _settings.Mist, on => _settings.Mist = on),
            Toggle("Lightning", _settings.Lightning, on => _settings.Lightning = on),
            Toggle("Birds", _settings.Birds, on => _settings.Birds = on),
            Toggle("Moving trees", _settings.MovingTrees, on => _settings.MovingTrees = on),
            new ToolStripSeparator(),
            Toggle("Sun and Moon on every view", _settings.SunAndMoonOnEveryView, on => _settings.SunAndMoonOnEveryView = on),
        ]);
        return menu;
    }

    public static void EditSettings(Settings settings)
    {
        if (!File.Exists(Settings.FilePath)) settings.Save();
        Open(Settings.FilePath);
    }

    public static void OpenLicences() => Open(Path.Combine(WebAssets.Folder, "notices.txt"));

    public static void Browse(string address)
    {
        try
        {
            using (Process.Start(new ProcessStartInfo(address) { UseShellExecute = true })) { }
        }
        catch (System.ComponentModel.Win32Exception error)
        {
            Log.Write($"browser: {error.Message}");
        }
    }

    public static void Open(string path)
    {
        try
        {
            if (File.Exists(path)) using (Process.Start(new ProcessStartInfo("notepad.exe", $"\"{path}\""))) { }
        }
        catch (System.ComponentModel.Win32Exception error)
        {
            Log.Write($"notepad: {error.Message}");
        }
    }
}
