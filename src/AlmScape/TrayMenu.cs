using System.Diagnostics;

namespace AlmScape;

/// <summary>The tray menu. It is filled each time it opens, so it always shows the current state.</summary>
internal sealed class TrayMenu : ContextMenuStrip
{
    private readonly Settings _settings;
    private readonly WeatherService _weather;
    private readonly UpdateService _updates;
    private readonly ViewFiles _files;

    /// <summary>Set here and in the settings window; not kept in the file.</summary>
    [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
    public bool Paused { get; set; }

    /// <summary>A setting or Paused has changed.</summary>
    public event Action? Changed;
    public event Action? SettingsWanted;
    public event Action? ExitWanted;
    public event Action? CardMoveWanted;

    public TrayMenu(Settings settings, WeatherService weather, UpdateService updates, ViewFiles files)
    {
        (_settings, _weather, _updates, _files) = (settings, weather, updates, files);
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
        // Only what is changed on a whim; the rest is in the settings window.
        Items.Add(ViewMenu());
        Items.Add(TimeMenu());
        var weather = Choice("Weather", WeatherService.Modes, _settings.Weather, id => _settings.Weather = id);
        if (_settings.Weather == "live") if (!_weather.HasReport) weather.Text = T("Weather: Automatic (no report yet)");
        Items.Add(weather);
        Items.Add(QualityMenu());
        if (_settings.ForecastCard != "off") Items.Add(Command("Move the card", () => CardMoveWanted?.Invoke()));
        Items.Add(Toggle("Pause", Paused, on => Paused = on));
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

    /// <summary>The views in a submenu for each country; the country of the current one is ticked.</summary>
    private ToolStripMenuItem ByCountry(string title, string? current, Action<string> chosen)
    {
        var menu = new ToolStripMenuItem(T(title));
        foreach (var country in Views.All.GroupBy(view => T(view.Country)).OrderBy(group => group.Key, StringComparer.CurrentCulture))
        {
            var views = ViewChoice(title, country, current, chosen);
            if (country.Any(view => view.Id == current))
            {
                menu.Text = views.Text;
                views.Checked = true;
            }
            views.Text = country.Key;
            menu.DropDownItems.Add(views);
        }
        return menu;
    }

    private ToolStripMenuItem ViewChoice(string title, IEnumerable<(string Id, string Name, string Country)> views,
        string? current, Action<string> chosen)
    {
        var listed = views.ToArray();
        var menu = Choice(title, listed.Select(view => (view.Id, view.Name)), current, chosen);
        // Those still to be downloaded.
        foreach (var (item, view) in menu.DropDownItems.Cast<ToolStripMenuItem>().Zip(listed))
            if (!_files.Usable(view.Id)) item.ShortcutKeyDisplayString = "↓";
        return menu;
    }

    /// <summary>The starred views and the current one, or all of them by country while none is starred.</summary>
    private ToolStripMenuItem Offered(string title, string? current, Action<string> chosen) =>
        _settings.Favourites.Count == 0
            ? ByCountry(title, current, chosen)
            : ViewChoice(title, Views.All.Where(view => _settings.Favourites.Contains(view.Id) || view.Id == current), current, chosen);

    /// <summary>The view of all monitors and, with more than one, of each of them.</summary>
    private ToolStripMenuItem ViewMenu()
    {
        var screens = Screen.AllScreens;
        var shown = screens.Select(screen => _settings.ViewFor(screen.DeviceName)).Distinct().ToArray();
        var menu = Offered("Background", shown.Length == 1 ? shown[0] : null, id =>
        {
            _settings.View = id;
            _settings.MonitorViews.Clear();
        });
        var rotation = Choice("Change background", Settings.Rotations, _settings.Rotation, id => _settings.Rotation = id);
        if (screens.Length < 2)
        {
            menu.DropDownItems.Add(new ToolStripSeparator());
            menu.DropDownItems.Add(rotation);
            return menu;
        }

        if (shown.Length > 1) menu.Text = T("Background: different on each monitor");
        menu.DropDownItems.Insert(0, new ToolStripMenuItem(T("All monitors")) { Enabled = false });
        menu.DropDownItems.Add(new ToolStripSeparator());
        for (var i = 0; i < screens.Length; i++)
        {
            var screen = screens[i];
            var title = screen.Primary
                ? T("Monitor {0} ({1} × {2}, main)", i + 1, screen.Bounds.Width, screen.Bounds.Height)
                : T("Monitor {0} ({1} × {2})", i + 1, screen.Bounds.Width, screen.Bounds.Height);
            menu.DropDownItems.Add(Offered(title, _settings.ViewFor(screen.DeviceName),
                id => _settings.MonitorViews[screen.DeviceName] = id));
        }
        menu.DropDownItems.Add(new ToolStripSeparator());
        menu.DropDownItems.Add(rotation);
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

    private ToolStripMenuItem QualityMenu()
    {
        var menu = Choice("Quality", Quality.Levels, _settings.Quality, id => _settings.Quality = id);
        if (_settings.LowerOnBattery && Quality.OnBattery) menu.Text = T("Quality: Low (on battery)");
        menu.DropDownItems.Add(new ToolStripSeparator());
        menu.DropDownItems.Add(Toggle("Low while on battery", _settings.LowerOnBattery, on => _settings.LowerOnBattery = on));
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
