using System.Runtime.InteropServices;

namespace AlmScape;

/// <summary>Hidden window that learns when the display is switched off.</summary>
internal sealed class PowerWatcher : NativeWindow, IDisposable
{
    private const int WM_POWERBROADCAST = 0x218;
    private const int PBT_POWERSETTINGCHANGE = 0x8013;
    private static readonly Guid ConsoleDisplayState = new("6fe69556-704a-47a0-8f24-c28d936fda47");

    public bool DisplayOff { get; private set; }

    public PowerWatcher()
    {
        CreateHandle(new CreateParams());
        var setting = ConsoleDisplayState;
        Native.RegisterPowerSettingNotification(Handle, ref setting, 0);
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == WM_POWERBROADCAST && m.WParam == PBT_POWERSETTINGCHANGE)
        {
            // POWERBROADCAST_SETTING: GUID, DWORD length, then the DWORD value (0 = off).
            if (Marshal.PtrToStructure<Guid>(m.LParam) == ConsoleDisplayState)
                DisplayOff = Marshal.ReadInt32(m.LParam, 20) == 0;
        }
        base.WndProc(ref m);
    }

    public void Dispose() => DestroyHandle();
}
