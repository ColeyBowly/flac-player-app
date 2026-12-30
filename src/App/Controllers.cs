using System.Runtime.InteropServices;

namespace Faceplate.App;

static class Controllers
{
    [StructLayout(LayoutKind.Sequential)] struct Capabilities { public byte Type, SubType; public ushort Flags, Buttons; public byte Lt, Rt; public short Lx, Ly, Rx, Ry; public ushort Low, High; }
    [DllImport("xinput1_4")] static extern uint XInputGetCapabilities(uint index, uint flags, out Capabilities c);
    /// <summary>Whether a guitar is plugged in. Web pages only see "a game pad", but Windows knows what kind.</summary>
    public static bool Guitar() { try { for (uint i = 0; i < 4; i++) if (XInputGetCapabilities(i, 0, out var c) == 0 && c.SubType is (6 or 7 or 11)) return true; } catch (DllNotFoundException) { } return false; }
}
