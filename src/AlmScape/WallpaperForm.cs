using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace AlmScape;

/// <summary>One borderless window with the renderer, for one monitor.</summary>
internal sealed class WallpaperForm : Form
{
    private readonly WebView2 _view = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.Black };
    // What the renderer was last told, by kind, as JSON.
    private readonly Dictionary<string, string> _state = [];
    private bool _ready;

    public Screen Monitor { get; }

    /// <summary>The renderer has died or cannot draw; the window is of no more use.</summary>
    public bool Failed { get; private set; }

    public bool Paused => _state.GetValueOrDefault("paused") == "true";

    /// <summary>What the renderer says.</summary>
    public event Action<string>? Said;

    /// <summary>A process of WebView2 has failed: which kind, its exit code and why.</summary>
    public event Action<string, int, string>? Died;

    public WallpaperForm(Screen monitor)
    {
        Monitor = monitor;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        Bounds = monitor.Bounds;
        BackColor = Color.Black;
        Controls.Add(_view);
    }

    protected override bool ShowWithoutActivation => true;

    public async Task StartAsync(CoreWebView2Environment environment)
    {
        await _view.EnsureCoreWebView2Async(environment);
        var core = _view.CoreWebView2;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.SetVirtualHostNameToFolderMapping("almscape.invalid",
            WebAssets.Folder, CoreWebView2HostResourceAccessKind.Allow);
        core.WebMessageReceived += (_, e) =>
        {
            var message = e.TryGetWebMessageAsString();
            // What is measured for the reports stays out of the log.
            if (!message.StartsWith("gpu", StringComparison.Ordinal)) Log.Write($"renderer {Monitor.DeviceName}: {message}");
            if (message.StartsWith("renderer error", StringComparison.Ordinal)) Failed = true;
            Said?.Invoke(message);
        };
        core.ProcessFailed += (_, e) =>
        {
            Log.Write($"renderer process failed: {e.ProcessFailedKind}");
            Died?.Invoke(e.ProcessFailedKind.ToString(), e.ExitCode, e.Reason.ToString());
            // The other processes are restarted by WebView2.
            if (e.ProcessFailedKind is CoreWebView2ProcessFailedKind.BrowserProcessExited
                or CoreWebView2ProcessFailedKind.RenderProcessExited) Failed = true;
        };
        core.NavigationCompleted += (_, e) =>
        {
            Log.Write($"renderer {Monitor.DeviceName}: loaded={e.IsSuccess}");
            _ready = e.IsSuccess;
            if (!_ready) Failed = true;
            foreach (var kind in _state.Keys) Send(kind);
        };
        core.Navigate("https://almscape.invalid/index.html");
    }

    /// <summary>Where the forecast card is on the screen, if it is shown.</summary>
    public async Task<Rectangle?> CardAsync()
    {
        if (!_ready || Failed) return null;
        var found = await _view.CoreWebView2.ExecuteScriptAsync(
            "(({x, y, width, height}) => [x, y, width, height].map(side => Math.round(side * devicePixelRatio)))" +
            "(document.getElementById('card').getBoundingClientRect())");
        return JsonSerializer.Deserialize<int[]>(found) is [var x, var y, var width and > 0, var height and > 0]
            ? new Rectangle(Monitor.Bounds.X + x, Monitor.Bounds.Y + y, width, height)
            : null;
    }

    /// <summary>Tells the renderer something, unless it already knows.</summary>
    public void Set(string kind, string json)
    {
        if (_state.TryGetValue(kind, out var known) && known == json) return;
        _state[kind] = json;
        if (kind == "paused") Log.Write($"{Monitor.DeviceName}: {(json == "true" ? "paused" : "running")}");
        Send(kind);
    }

    private void Send(string kind)
    {
        if (!_ready || Failed) return;
        try
        {
            _view.CoreWebView2.PostWebMessageAsString($"{kind}:{_state[kind]}");
        }
        // The browser process is gone, and its event has not come yet.
        catch (Exception error) when (error is InvalidOperationException or System.Runtime.InteropServices.COMException)
        {
            Log.Write($"renderer {Monitor.DeviceName}: {error.Message}");
            Failed = true;
        }
    }
}
