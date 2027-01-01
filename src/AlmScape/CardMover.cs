namespace AlmScape;

/// <summary>A see-through window over the forecast card, dragged to where the card is to stand. The wallpaper itself
/// lies under the desktop icons, where the mouse does not reach it.</summary>
internal sealed class CardMover : Form
{
    // The card's own distance from the edges, as a share of the screen's height, and how near it catches there.
    private const double Margin = 0.025, Catch = 0.02;

    private readonly Screen _screen;
    private Point? _held;

    /// <summary>The card is to stand here now.</summary>
    public event Action<string, double[]>? Moved;

    public CardMover(Screen screen, Rectangle card)
    {
        _screen = screen;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        KeyPreview = true;
        StartPosition = FormStartPosition.Manual;
        Bounds = card;
        Opacity = 0.75;
        BackColor = Color.FromArgb(34, 50, 82);
        ForeColor = Color.White;
        Cursor = Cursors.SizeAll;

        var hint = new Label
        {
            Text = T("Drag the card where you want it"),
            Dock = DockStyle.Fill,
            TextAlign = ContentAlignment.MiddleCenter,
        };
        var buttons = new FlowLayoutPanel { Dock = DockStyle.Bottom, AutoSize = true, FlowDirection = FlowDirection.RightToLeft };
        var cancel = Answer("Cancel", DialogResult.Cancel);
        var done = Answer("Done", DialogResult.OK);
        buttons.Controls.AddRange([cancel, done]);
        Controls.Add(hint);
        Controls.Add(buttons);
        (AcceptButton, CancelButton) = (done, cancel);

        foreach (var surface in new Control[] { this, hint, buttons })
        {
            surface.MouseDown += (_, e) => { if (e.Button == MouseButtons.Left) _held = PointToClient(Cursor.Position); };
            surface.MouseMove += (_, _) => Drag();
            surface.MouseUp += (_, _) => _held = null;
        }
    }

    private Button Answer(string text, DialogResult result)
    {
        var button = new Button { Text = T(text), AutoSize = true, Cursor = Cursors.Default, ForeColor = Color.Black, BackColor = Color.White };
        button.Click += (_, _) =>
        {
            DialogResult = result;
            Close();
        };
        return button;
    }

    private void Drag()
    {
        if (_held is not { } held) return;
        var free = _screen.WorkingArea;
        var margin = (int)(_screen.Bounds.Height * Margin);
        var catches = (int)(_screen.Bounds.Height * Catch);
        var x = Along(Cursor.Position.X - held.X, Width, free.Left, free.Right);
        var y = Along(Cursor.Position.Y - held.Y, Height, free.Top, free.Bottom);
        Location = new Point(x, y);
        var (corner, offset) = Place(_screen.Bounds, Bounds);
        Moved?.Invoke(corner, offset);

        // Held inside what the taskbar leaves, and caught at the distance the corners have.
        int Along(int at, int length, int from, int to)
        {
            if (Math.Abs(at - (from + margin)) < catches) at = from + margin;
            if (Math.Abs(at - (to - margin - length)) < catches) at = to - margin - length;
            return Math.Clamp(at, from, Math.Max(from, to - length));
        }
    }

    /// <summary>The nearest corner and the distance from its two edges, as shares of the screen: a card that grows
    /// then grows inwards, and another resolution keeps it in its place.</summary>
    public static (string Corner, double[] Offset) Place(Rectangle screen, Rectangle card)
    {
        var left = card.Left + card.Width / 2 < screen.Left + screen.Width / 2;
        var top = card.Top + card.Height / 2 < screen.Top + screen.Height / 2;
        var x = left ? card.Left - screen.Left : screen.Right - card.Right;
        var y = top ? card.Top - screen.Top : screen.Bottom - card.Bottom;
        return ($"{(top ? "top" : "bottom")}-{(left ? "left" : "right")}",
            [Math.Round((double)x / screen.Width, 4), Math.Round((double)y / screen.Height, 4)]);
    }
}
