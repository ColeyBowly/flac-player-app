using NAudio.CoreAudioApi;
using NAudio.CoreAudioApi.Interfaces;

namespace Faceplate.Engine;

/// <summary>
/// Lists outputs on its own thread. Listing asks every driver for its name and can take
/// hundreds of milliseconds, so it must never share a thread with decoding.
/// </summary>
internal sealed class DeviceWatcher : IMMNotificationClient, IDisposable
{
    readonly AutoResetEvent changed = new(true);
    readonly Action found;
    volatile bool stop;
    internal volatile OutputDevice[]? Latest;

    internal DeviceWatcher(Action found)
    {
        this.found = found;
        new Thread(Run) { IsBackground = true, Name = "Faceplate devices", Priority = ThreadPriority.BelowNormal }.Start();
    }

    void Run()
    {
        MMDeviceEnumerator? names = null;
        try
        {
            try { names = new(); names.RegisterEndpointNotificationCallback(this); } catch (Exception) { /* The slow poll still works. */ }
            while (!stop)
            {
                changed.WaitOne(30_000);
                if (stop) break;
                try { Latest = Wasapi.List(); found(); } catch (Exception) { /* Windows Audio is restarting. Try again later. */ }
                Thread.Sleep(150); // one unplug raises several notifications
            }
        }
        finally
        {
            try { names?.UnregisterEndpointNotificationCallback(this); names?.Dispose(); } catch (Exception) { }
        }
    }

    public void Dispose() { stop = true; changed.Set(); }
    public void OnDeviceStateChanged(string id, DeviceState state) => changed.Set();
    public void OnDeviceAdded(string id) => changed.Set();
    public void OnDeviceRemoved(string id) => changed.Set();
    public void OnDefaultDeviceChanged(DataFlow flow, Role role, string id) => changed.Set();
    public void OnPropertyValueChanged(string id, PropertyKey key) { }
}
