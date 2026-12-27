using System.Globalization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace AlmScape;

/// <summary>One borderless window with the renderer, for one monitor.</summary>
internal sealed class WallpaperForm : Form
{
    private readonly WebView2 _view = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.Black };
    private readonly Settings _settings;
    private bool _ready;
    private bool _paused;
    private string _weather = "";
    private string _options = "";

    public Screen Monitor { get; }

    public WallpaperForm(Screen monitor, Settings settings)
    {
        Monitor = monitor;
        _settings = settings;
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
        core.WebMessageReceived += (_, e) => Log.Write($"renderer {Monitor.DeviceName}: {e.TryGetWebMessageAsString()}");
        core.ProcessFailed += (_, e) => Log.Write($"renderer process failed: {e.ProcessFailedKind}");
        core.NavigationCompleted += (_, e) =>
        {
            _ready = e.IsSuccess;
            Log.Write($"renderer {Monitor.DeviceName}: loaded={e.IsSuccess}");
            Send();
            SendWeather();
            SendOptions();
        };
        core.Navigate(string.Create(CultureInfo.InvariantCulture,
            $"https://almscape.invalid/index.html?lat={_settings.Latitude}&lon={_settings.Longitude}&view={Uri.EscapeDataString(_settings.ViewFor(Monitor.DeviceName))}&daytime={Uri.EscapeDataString(_settings.TimeOfDay)}&season={Uri.EscapeDataString(_settings.Season)}"));
    }

    public void SetPaused(bool paused)
    {
        if (_paused == paused) return;
        _paused = paused;
        Log.Write($"{Monitor.DeviceName}: {(paused ? "paused" : "running")}");
        Send();
    }

    public void SetWeather(string message)
    {
        if (_weather == message) return;
        _weather = message;
        SendWeather();
    }

    public void SetOptions(string message)
    {
        if (_options == message) return;
        _options = message;
        SendOptions();
    }

    private void SendOptions()
    {
        if (_ready && _options.Length > 0) _view.CoreWebView2.PostWebMessageAsString("options:" + _options);
    }

    private void SendWeather()
    {
        if (_ready && _weather.Length > 0) _view.CoreWebView2.PostWebMessageAsString("weather:" + _weather);
    }

    private void Send()
    {
        if (_ready) _view.CoreWebView2.PostWebMessageAsString(_paused ? "pause" : "resume");
    }
}
