using System.Diagnostics;
using System.Globalization;
using System.Text.RegularExpressions;

namespace AlmScape;

/// <summary>
/// Asks for the place whose weather, Sun and Moon the wallpaper shows.
/// Not modal, which would switch off the tray menu while it is open.
/// </summary>
internal sealed partial class LocationDialog : Form
{
    private readonly TextBox _search = new() { Width = 320, PlaceholderText = T("Town or place") };
    private readonly ListBox _found = new() { Width = 400, Height = 110, IntegralHeight = false };
    private readonly TextBox _input = new() { Width = 400 };
    private readonly CheckBox _follow = new() { AutoSize = true, Text = T("Keep following this computer's location") };
    private readonly Label _place = new() { AutoSize = true, MaximumSize = new Size(400, 0), UseMnemonic = false };
    private readonly Label _error = new() { AutoSize = true, MaximumSize = new Size(400, 0),
        ForeColor = Application.IsDarkModeEnabled ? Color.Salmon : Color.Firebrick };

    public double Latitude { get; private set; }
    public double Longitude { get; private set; }
    /// <summary>The name shown for the accepted coordinates; null when it is not known.</summary>
    public string? PlaceName { get; private set; }
    public bool Follow => _follow.Checked;

    public event Action? Accepted;

    private (string Text, string Name) _picked = ("", "");
    private readonly Settings _settings;

    public LocationDialog(Settings settings)
    {
        _settings = settings;
        var (latitude, longitude, place) = (settings.Latitude, settings.Longitude, settings.Place);
        Text = T("AlmScape location");
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleDimensions = new SizeF(96, 96);
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        TopMost = true;
        Icon = AppInfo.Icon(SystemInformation.SmallIconSize);

        _input.Text = string.Create(CultureInfo.InvariantCulture, $"{latitude}, {longitude}");
        if (place is not null) _picked = (_input.Text, place);
        ShowPlace();
        _follow.Checked = settings.FollowLocation;
        _input.TextChanged += (_, _) =>
        {
            // Typing a place means staying with it. Text set by the program leaves Modified false.
            if (_input.Modified) _follow.Checked = false;
            ShowPlace();
        };
        var ok = new Button { Text = "OK", AutoSize = true };
        var cancel = new Button { Text = T("Cancel"), AutoSize = true };
        ok.Click += (_, _) => Accept();
        cancel.Click += (_, _) => Close();
        CancelButton = cancel;
        var search = new Button { Text = T("Search"), AutoSize = true };
        search.Click += async (_, _) => await Try(search, SearchAsync);
        var here = new Button { Text = T("Use my location"), AutoSize = true };
        here.Click += async (_, _) => await Try(here, LocateAsync);
        // Enter searches while typing a name, and confirms elsewhere.
        AcceptButton = ok;
        _search.Enter += (_, _) => AcceptButton = search;
        _search.Leave += (_, _) => AcceptButton = ok;
        _found.SelectedIndexChanged += (_, _) =>
        {
            if (_found.SelectedItem is not Place place) return;
            _follow.Checked = false;
            Fill(place.Latitude, place.Longitude);
            Pick(place.Name);
        };
        _found.DoubleClick += (_, _) =>
        {
            if (_found.SelectedItem is not null) Accept();
        };
        // Ticked by hand: find the position at once, which also tells when Windows does not allow it.
        _follow.Click += async (_, _) =>
        {
            if (_follow.Checked) await Try(here, LocateAsync);
        };
        var searching = new FlowLayoutPanel { AutoSize = true, WrapContents = false, Margin = new Padding(0) };
        searching.Controls.AddRange([_search, search]);

        var buttons = new FlowLayoutPanel { AutoSize = true, Anchor = AnchorStyles.Right };
        buttons.Controls.AddRange([ok, cancel]);
        var layout = new TableLayoutPanel { AutoSize = true, ColumnCount = 1, Padding = new Padding(12) };
        layout.Controls.Add(searching);
        layout.Controls.Add(_found);
        layout.Controls.Add(here);
        layout.Controls.Add(_follow);
        layout.Controls.Add(_place);
        layout.Controls.Add(new Label { AutoSize = true, Text = T("GPS latitude, longitude, for example 47.4212, 10.9853") });
        layout.Controls.Add(_input);
        layout.Controls.Add(_error);
        layout.Controls.Add(new Label
        {
            AutoSize = true, ForeColor = SystemColors.GrayText, Text = T("Place names: GeoNames, © OpenStreetMap contributors"),
        });
        layout.Controls.Add(buttons);
        Controls.Add(layout);
    }

    private void Pick(string name)
    {
        _picked = (_input.Text, name);
        ShowPlace();
    }

    private void ShowPlace() =>
        _place.Text = _input.Text == _picked.Text ? T("Location: {0}", T(_picked.Name)) : T("Location: at these coordinates");

    private void Fill(double latitude, double longitude) =>
        _input.Text = string.Create(CultureInfo.InvariantCulture, $"{Math.Round(latitude, 4)}, {Math.Round(longitude, 4)}");

    private async Task SearchAsync()
    {
        if (string.IsNullOrWhiteSpace(_search.Text)) return;
        var places = await Places.SearchAsync(_search.Text.Trim());
        if (IsDisposed) return;
        _found.Items.Clear();
        _found.Items.AddRange([.. places]);
        if (places.Count == 0) _error.Text = T("Nothing found.");
        else
        {
            _found.SelectedIndex = 0;
            _found.Focus(); // So that Enter now confirms.
        }
    }

    private async Task LocateAsync()
    {
        var position = await Places.CurrentAsync();
        if (IsDisposed) return;
        if (position is { } found)
        {
            Fill(found.Latitude, found.Longitude);
            // Read now, not when the dialog opened: it can be switched off meanwhile.
            if (!_settings.LookUpPlaceNames) return;
            var filled = _input.Text;
            try
            {
                var name = await Places.NameAsync(found.Latitude, found.Longitude);
                // The coordinates may have changed while waiting.
                if (name is not null && !IsDisposed && _input.Text == filled) Pick(name);
            }
            // The coordinates are what counts; a missing name is no failure.
            catch (Exception error)
            {
                Log.Write($"place name: {error.Message}");
            }
            return;
        }
        _follow.Checked = false;
        _error.Text = T("Windows does not allow it. Turn on location access for desktop apps, then try again.");
        Process.Start(new ProcessStartInfo("ms-settings:privacy-location") { UseShellExecute = true });
    }

    private async Task Try(Button button, Func<Task> action)
    {
        _error.Text = "";
        button.Enabled = false;
        try
        {
            await action();
        }
        // Network and location errors have many types; none of them may take the wallpaper down.
        catch (Exception error)
        {
            Log.Write($"location: {error.Message}");
            if (!IsDisposed) _error.Text = T("That did not work, see the log.");
        }
        finally
        {
            if (!IsDisposed) button.Enabled = true;
        }
    }

    /// <summary>Accepts what maps copy, "47.42, 10.98", and decimal commas, "47,42; 10,98".</summary>
    public static bool TryParse(string text, out double latitude, out double longitude)
    {
        latitude = longitude = 0;
        var match = Coordinates().Match(text);
        return match.Success
            && TryNumber(match.Groups[1].Value, 90, out latitude)
            && TryNumber(match.Groups[2].Value, 180, out longitude);
    }

    private static bool TryNumber(string text, double limit, out double value) =>
        double.TryParse(text.Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out value)
        && Math.Abs(value) <= limit;

    private void Accept()
    {
        if (!TryParse(_input.Text, out var latitude, out var longitude))
        {
            _error.Text = T("Enter two numbers: latitude -90 to 90, longitude -180 to 180.");
            return;
        }
        (Latitude, Longitude) = (latitude, longitude);
        PlaceName = _input.Text == _picked.Text ? _picked.Name : null;
        Accepted?.Invoke();
        Close();
    }

    [GeneratedRegex(@"^\s*([+-]?\d+(?:[.,]\d+)?)(?:\s*[,;]\s*|\s+)([+-]?\d+(?:[.,]\d+)?)\s*$")]
    private static partial Regex Coordinates();
}
