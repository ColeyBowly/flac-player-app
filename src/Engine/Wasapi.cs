using NAudio.CoreAudioApi;
using System.Runtime.InteropServices;
using System.Diagnostics;

namespace Faceplate.Engine;

internal sealed class Wasapi : ISink
{
    // Keep the native WAVEFORMATEXTENSIBLE fields explicit. In particular a
    // 32-bit container is not necessarily float or even 32 valid PCM bits.
    [StructLayout(LayoutKind.Sequential, Pack = 2)]
    internal struct Wave
    {
        public ushort Tag, Channels;
        public int Rate, ByteRate;
        public ushort Align, Bits, Extra, Valid;
        public uint Mask;
        public Guid Subtype;

        public static Wave Pcm(int rate, int channels, int bits, int valid, bool basic)
        {
            int align = channels * bits / 8;
            return new()
            {
                Tag = basic ? (ushort)1 : (ushort)65534, Channels = (ushort)channels, Rate = rate,
                ByteRate = rate * align, Align = (ushort)align, Bits = (ushort)bits,
                Extra = basic ? (ushort)0 : (ushort)22, Valid = (ushort)valid,
                Mask = channels switch { 1 => 4, 2 => 3, 3 => 7, 4 => 0x33, 5 => 0x37, 6 => 63, 7 => 0x70f, 8 => 0x63f, _ => 0 },
                Subtype = PcmId
            };
        }

        public readonly EndpointFormat Format
        {
            get
            {
                bool floating = Tag == 3 || (Tag == 65534 && Subtype == FloatId);
                int valid = Tag == 65534 && Valid != 0 ? Valid : Bits;
                if ((!floating && Tag != 1 && (Tag != 65534 || Subtype != PcmId)) ||
                    Bits is not (16 or 24 or 32) || valid < 1 || valid > Bits || floating && Bits != 32 ||
                    Channels is < 1 or > 8 || Rate is < 1000 or > 768000 || Align != Channels*Bits/8)
                    throw new NotSupportedException("Unsupported Windows audio endpoint format.");
                return new(Rate, Channels, Bits, valid, floating);
            }
        }
    }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface Devices
    {
        void EnumAudioEndpoints(int flow, int state, out nint devices);
        void GetDefaultAudioEndpoint(int flow, int role, out Device device);
        void GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out Device device);
    }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface Device
    {
        void Activate(in Guid iid, int context, nint parameters, out Client client);
    }
    [ComImport, Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface Client
    {
        [PreserveSig] int Initialize(int mode, uint flags, long duration, long period, in Wave format, nint session);
        void GetBufferSize(out int frames);
        void GetStreamLatency(out long latency);
        void GetCurrentPadding(out int frames);
        [PreserveSig] int IsFormatSupported(int mode, in Wave format, nint closest);
        void GetMixFormat(out nint wave);
        void GetDevicePeriod(out long normal, out long minimum);
        void Start();
        void Stop();
        void Reset();
        void SetEventHandle(nint handle);
        void GetService(in Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object value);
    }
    [ComImport, Guid("F294ACFC-3146-4483-A7BF-ADDCA7C260E2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface Writer
    {
        void GetBuffer(int frames, out nint bytes);
        void ReleaseBuffer(int frames, int flags);
    }
    [ComImport, Guid("CD63314F-3FBA-4A1B-812C-EF96358728E7"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface Clock
    {
        void GetFrequency(out ulong frequency);
        [PreserveSig] int GetPosition(out ulong position, out ulong qpc);
    }
    [DllImport("avrt.dll", CharSet = CharSet.Unicode)]
    static extern nint AvSetMmThreadCharacteristics(string name, out uint index);
    [DllImport("avrt.dll")]
    static extern bool AvRevertMmThreadCharacteristics(nint handle);
    static readonly Guid PcmId = new("00000001-0000-0010-8000-00AA00389B71");
    static readonly Guid FloatId = new("00000003-0000-0010-8000-00AA00389B71");
    static readonly Guid EnumeratorId = new("BCDE0395-E52F-467C-8E3D-C4579291692E");
    readonly AutoResetEvent ready = new(false);
    Client? client;
    Writer? writer;
    Clock? clock;
    ulong frequency;
    public EndpointFormat Format { get; private set; }
    public int BufferFrames { get; private set; }
    public string Name { get; }
    public OutputMode Mode { get; private set; }
    public string? Fallback { get; private set; }

    internal static OutputDevice[] List()
    {
        using var enumerator = new MMDeviceEnumerator();
        string? primary = null;
        try
        {
            using var def = enumerator.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia);
            primary = def.ID;
        }
        catch (COMException) { }
        var devices = new List<OutputDevice>();
        foreach (var endpoint in enumerator.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active))
        {
            using (endpoint)
            {
                try { devices.Add(new(endpoint.ID, endpoint.FriendlyName, endpoint.ID == primary)); }
                catch (COMException) { }
            }
        }
        return devices.ToArray();
    }

    internal Wasapi(AudioFormat input, EngineSettings settings, bool allowShared = true)
    {
        using var names = new MMDeviceEnumerator();
        using var selected = settings.DeviceId == null
            ? names.GetDefaultAudioEndpoint(DataFlow.Render, Role.Multimedia) : names.GetDevice(settings.DeviceId);
        if (selected.DataFlow != DataFlow.Render || selected.State != DeviceState.Active)
            throw new InvalidOperationException("Selected output device is unavailable.");
        Name = selected.FriendlyName;
        var devices = (Devices)Activator.CreateInstance(Type.GetTypeFromCLSID(EnumeratorId, true)!)!;
        Device? device = null;
        try
        {
            devices.GetDevice(selected.ID, out device);
            if (settings.Mode == OutputMode.Exclusive)
            {
                try
                {
                    // Another program, or our own last track, may be a moment away from letting go.
                    for (var started = Stopwatch.GetTimestamp(); ;)
                        try { Open(device, input, settings.BufferMs, true); return; }
                        catch (COMException e) when ((uint)e.HResult == 0x8889000A && Stopwatch.GetElapsedTime(started).TotalMilliseconds < 1200) { Release(); Thread.Sleep(60); }
                }
                catch (Exception e) when (e is COMException or NotSupportedException or ArgumentException)
                {
                    Release();
                    if (!allowShared) throw;
                    Fallback = "Exclusive mode unavailable. " + Explain(e);
                }
            }
            Open(device, input, settings.BufferMs, false);
        }
        catch { Dispose(); throw; }
        finally
        {
            if (device != null) Marshal.ReleaseComObject(device);
            Marshal.ReleaseComObject(devices);
        }
    }

    internal static string Explain(Exception e) => (uint)e.HResult switch
    {
        0x8889000A => "The device is in use.",
        0x8889000E => "Windows has disabled exclusive mode for this device.",
        0x88890004 or 0x88890026 => "The audio device was disconnected or invalidated.",
        0x88890008 => "The device rejected the audio format.",
        0x88890010 => "The Windows Audio service is unavailable.",
        0x80070490 => "The selected audio device could not be found.",
        _ => e.Message
    };

    internal static IEnumerable<Wave> Candidates(AudioFormat input, int mixRate, int mixChannels = 2)
    {
        int[] common = [44100, 48000, 88200, 96000, 176400, 192000, 352800, 384000];
        int[] rates = new[] {input.SampleRate, mixRate}.Concat(common).Distinct()
            .OrderBy(rate => rate == input.SampleRate ? 0 : rate % input.SampleRate == 0 ? 1 : rate >= input.SampleRate ? 2 : 3)
            .ThenBy(rate => Math.Abs(rate - input.SampleRate)).ToArray();
        // 16-bit files prefer a 24-bit stream too. At unity it is the same samples with
        // zero padding, and with volume or EQ the dither sits 48 dB lower than at 16 bits.
        (int bits, int valid)[] widths = input.BitDepth switch
        {
            <= 24 => [(24,24), (32,24), (32,32), (16,16)],
            _ => [(32,32), (32,24), (24,24), (16,16)]
        };
        foreach (int channels in new[] {input.Channels, mixChannels, 2}.Where(c => c is >= 1 and <= 8).Distinct())
        foreach (int rate in rates)
        foreach (var (bits, valid) in widths)
        {
            var wave = Wave.Pcm(rate, channels, bits, valid, false);
            yield return wave;
            if (channels == 6) { wave.Mask = 0x60f; yield return wave; }
            if (channels <= 2 && bits == valid) yield return Wave.Pcm(rate, channels, bits, valid, true);
        }
    }

    void Open(Device device, AudioFormat input, int milliseconds, bool exclusive)
    {
        Mode = exclusive ? OutputMode.Exclusive : OutputMode.Shared;
        device.Activate(typeof(Client).GUID, 23, 0, out client);
        client.GetMixFormat(out nint pointer);
        Wave wave;
        try
        {
            wave = default;
            // WAVEFORMATEX is only 18 bytes for legacy shared formats.
            unsafe
            {
                int size = Marshal.ReadInt16(pointer, 16) >= 22 ? 40 : 18;
                new ReadOnlySpan<byte>((void*)pointer, size).CopyTo(new Span<byte>(&wave, 40));
            }
        }
        finally { Marshal.FreeCoTaskMem(pointer); }
        if (exclusive)
        {
            wave = Candidates(input, wave.Rate, wave.Channels).FirstOrDefault(w => client.IsFormatSupported(1, w, 0) == 0);
            if (wave.Rate == 0) throw new NotSupportedException("The device accepts no compatible PCM format.");
        }
        Format = wave.Format;
        client.GetDevicePeriod(out long normal, out long minimum);
        long duration = Math.Clamp(milliseconds, 10, 400) * 10000L;
        duration = exclusive ? Math.Max(minimum, Math.Min(500000, duration / 2)) : Math.Max(normal, duration);
        int hr = client.Initialize(exclusive ? 1 : 0, 0x40000, duration, exclusive ? duration : 0, wave, 0);
        if (exclusive && (uint)hr == 0x88890019)
        {
            client.GetBufferSize(out int aligned);
            Release();
            device.Activate(typeof(Client).GUID, 23, 0, out client);
            duration = (long)Math.Round(10000000d * aligned / wave.Rate);
            hr = client.Initialize(1, 0x40000, duration, duration, wave, 0);
        }
        Marshal.ThrowExceptionForHR(hr);
        client.GetBufferSize(out int frames);
        BufferFrames = frames;
        client.SetEventHandle(ready.SafeWaitHandle.DangerousGetHandle());
        client.GetService(typeof(Writer).GUID, out object render);
        writer = (Writer)render;
        client.GetService(typeof(Clock).GUID, out object timer);
        clock = (Clock)timer;
        clock.GetFrequency(out frequency);
        if (frequency == 0) throw new NotSupportedException("The device has no usable clock.");
    }

    unsafe void Write(Renderer renderer, int count)
    {
        writer!.GetBuffer(count, out var address);
        try { renderer.Render(new Span<byte>((void*)address, count * Format.Bytes)); }
        finally { writer.ReleaseBuffer(count, 0); }
    }

    public void Run(Renderer renderer)
    {
        var mmcss = AvSetMmThreadCharacteristics("Pro Audio", out _);
        try
        {
            Write(renderer, BufferFrames);
            client!.Start();
            renderer.Clock(0);
            try
            {
                long lastAdvance = Stopwatch.GetTimestamp();
                ulong last = 0;
                while (!renderer.Halt)
                {
                    if (!ready.WaitOne(1500)) throw new TimeoutException("Audio endpoint stopped signalling buffers.");
                    int hr = clock!.GetPosition(out ulong position, out _);
                    Marshal.ThrowExceptionForHR(hr);
                    if (position > last)
                    {
                        last = position;
                        lastAdvance = Stopwatch.GetTimestamp();
                    }
                    else if (Stopwatch.GetElapsedTime(lastAdvance).TotalSeconds > 2)
                        throw new TimeoutException("The audio device clock stopped.");
                    // IAudioClock counts frames played, excluding data still queued.
                    // No second subtraction of the WASAPI buffer duration.
                    renderer.Clock((long)(position * (double)Format.Rate / frequency));
                    int padding = 0;
                    if (Mode == OutputMode.Shared) client.GetCurrentPadding(out padding);
                    if (padding < BufferFrames) Write(renderer, BufferFrames - padding);
                }
            }
            finally { client.Stop(); }
        }
        finally { if (mmcss != 0) AvRevertMmThreadCharacteristics(mmcss); }
    }

    void Release()
    {
        if (clock != null) Marshal.ReleaseComObject(clock);
        if (writer != null) Marshal.ReleaseComObject(writer);
        if (client != null) Marshal.ReleaseComObject(client);
        clock = null;
        writer = null;
        client = null;
    }
    public void Dispose()
    {
        Release();
        ready.Dispose();
    }
}
