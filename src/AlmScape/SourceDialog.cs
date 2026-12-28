namespace AlmScape;

/// <summary>
/// Asks for what some weather sources need: the key of OpenWeatherMap, and the address and key of an own source.
/// Not modal, which would switch off the tray menu while it is open.
/// </summary>
internal sealed class SourceDialog : Form
{
    public event Action? Accepted;

    public SourceDialog(Settings settings)
    {
        Text = T("AlmScape weather sources");
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleDimensions = new SizeF(96, 96);
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        TopMost = true;
        Icon = AppInfo.Icon(SystemInformation.SmallIconSize);

        var openWeather = KeyBox(settings.OpenWeatherMapKey);
        var address = new TextBox { Width = 520, Text = settings.CustomAddress };
        var key = KeyBox(settings.CustomKey);

        var ok = new Button { Text = "OK", AutoSize = true };
        var cancel = new Button { Text = T("Cancel"), AutoSize = true };
        ok.Click += (_, _) =>
        {
            settings.OpenWeatherMapKey = Secret.Hide(openWeather.Text.Trim());
            settings.CustomAddress = TmepDialog.IsAddress(address.Text.Trim()) ? address.Text.Trim() : "";
            settings.CustomKey = Secret.Hide(key.Text.Trim());
            Accepted?.Invoke();
            Close();
        };
        cancel.Click += (_, _) => Close();
        AcceptButton = ok;
        CancelButton = cancel;

        var buttons = new FlowLayoutPanel { AutoSize = true, Anchor = AnchorStyles.Right };
        buttons.Controls.AddRange([ok, cancel]);
        var layout = new TableLayoutPanel { AutoSize = true, ColumnCount = 1, Padding = new Padding(12) };
        layout.Controls.AddRange(
        [
            Line("OpenWeatherMap API key"), openWeather,
            Line("Address of an own source that answers like Open-Meteo, starting with https:// or http://"), address,
            Note("{latitude}, {longitude} and {key} in the address are filled in."),
            Line("Its key, if it wants one"), key,
            Note("Keys are stored encrypted for your Windows account."),
            buttons,
        ]);
        Controls.Add(layout);
    }

    private static TextBox KeyBox(string hidden) =>
        new() { Width = 520, UseSystemPasswordChar = true, Text = Secret.Reveal(hidden) };

    private static Label Line(string text) => new() { AutoSize = true, Text = T(text) };

    private static Label Note(string text) => new() { AutoSize = true, Text = T(text), ForeColor = SystemColors.GrayText };
}
