namespace AlmScape;

/// <summary>
/// Asks for the addresses of the TMEP sensors the forecast card shows.
/// Not modal, which would switch off the tray menu while it is open.
/// </summary>
internal sealed class TmepDialog : Form
{
    private readonly TextBox _input = new()
    {
        Width = 520, Height = 100, Multiline = true, AcceptsReturn = true, WordWrap = false, ScrollBars = ScrollBars.Both,
    };

    public List<string> Addresses => [.. _input.Lines.Select(line => line.Trim()).Where(IsAddress).Distinct()];

    public event Action? Accepted;

    public TmepDialog(IEnumerable<string> addresses)
    {
        Text = T("AlmScape TMEP sensors");
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MaximizeBox = MinimizeBox = false;
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleDimensions = new SizeF(96, 96);
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        TopMost = true;
        Icon = AppInfo.Icon(SystemInformation.SmallIconSize);

        _input.Lines = [.. addresses];
        var ok = new Button { Text = "OK", AutoSize = true };
        var cancel = new Button { Text = T("Cancel"), AutoSize = true };
        ok.Click += (_, _) =>
        {
            Accepted?.Invoke();
            Close();
        };
        cancel.Click += (_, _) => Close();
        CancelButton = cancel;

        var buttons = new FlowLayoutPanel { AutoSize = true, Anchor = AnchorStyles.Right };
        buttons.Controls.AddRange([ok, cancel]);
        var layout = new TableLayoutPanel { AutoSize = true, ColumnCount = 1, Padding = new Padding(12) };
        layout.Controls.Add(new Label
        {
            AutoSize = true, Text = T("Address of the JSON export of a sensor, one on each line, starting with https:// or http://"),
        });
        layout.Controls.Add(_input);
        layout.Controls.Add(new Label
        {
            AutoSize = true, ForeColor = SystemColors.GrayText,
            Text = T("Shown on the forecast card. The addresses stay in the settings file on this computer."),
        });
        layout.Controls.Add(buttons);
        Controls.Add(layout);
    }

    public static bool IsAddress(string? text) =>
        Uri.TryCreate(text, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp);
}
