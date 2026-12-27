using System.Globalization;
using System.Text.RegularExpressions;

namespace AlmScape;

/// <summary>Asks for the GPS coordinates whose weather, Sun and Moon the wallpaper shows.</summary>
internal sealed partial class LocationDialog : Form
{
    private readonly TextBox _input = new() { Width = 320 };
    private readonly Label _error = new() { AutoSize = true, ForeColor = Color.Firebrick };

    public double Latitude { get; private set; }
    public double Longitude { get; private set; }

    public LocationDialog(double latitude, double longitude)
    {
        Text = "AlmScape location";
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleDimensions = new SizeF(96, 96);
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        TopMost = true;

        _input.Text = string.Create(CultureInfo.InvariantCulture, $"{latitude}, {longitude}");
        var ok = new Button { Text = "OK", AutoSize = true };
        var cancel = new Button { Text = "Cancel", AutoSize = true, DialogResult = DialogResult.Cancel };
        ok.Click += (_, _) => Accept();
        AcceptButton = ok;
        CancelButton = cancel;

        var buttons = new FlowLayoutPanel { AutoSize = true, Anchor = AnchorStyles.Right };
        buttons.Controls.AddRange([ok, cancel]);
        var layout = new TableLayoutPanel { AutoSize = true, ColumnCount = 1, Padding = new Padding(12) };
        layout.Controls.Add(new Label { AutoSize = true, Text = "GPS latitude, longitude, for example 47.4212, 10.9853" });
        layout.Controls.Add(_input);
        layout.Controls.Add(_error);
        layout.Controls.Add(buttons);
        Controls.Add(layout);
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
            _error.Text = "Enter two numbers: latitude -90 to 90, longitude -180 to 180.";
            return;
        }
        (Latitude, Longitude) = (latitude, longitude);
        DialogResult = DialogResult.OK;
    }

    [GeneratedRegex(@"^\s*([+-]?\d+(?:[.,]\d+)?)(?:\s*[,;]\s*|\s+)([+-]?\d+(?:[.,]\d+)?)\s*$")]
    private static partial Regex Coordinates();
}
