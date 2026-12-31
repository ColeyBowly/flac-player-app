using System.IO.Pipes;
using System.Text.Json;

namespace Faceplate.App;

static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        if (NoteMaker.Decode(args)) return;
        // One player per data folder. A second launch hands its files to the first and exits.
        var key = "Faceplate-" + Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(Store.Data.ToLowerInvariant())))[..12];
        using var mutex = new Mutex(true, "Local\\" + key, out var first);
        if (!first)
        {
            try
            {
                using var pipe = new NamedPipeClientStream(".", key, PipeDirection.Out, PipeOptions.CurrentUserOnly);
                pipe.Connect(2000);
                JsonSerializer.Serialize(pipe, args.Select(Path.GetFullPath).ToArray());
            }
            catch (Exception e) when (e is IOException or TimeoutException or UnauthorizedAccessException) { }
            return;
        }
        using var running = Store.Override is null ? new Mutex(false, "Local\\Faceplate-Running") : null; // tells the installer to wait
        ApplicationConfiguration.Initialize();
        Application.ThreadException += (_, e) => Store.Log(e.Exception);
        AppDomain.CurrentDomain.UnhandledException += (_, e) => Store.Log(e.ExceptionObject);
        var form = new MainForm(args.Select(Path.GetFullPath).ToArray());
        _ = Listen(key, form);
        Application.Run(form);
    }

    static async Task Listen(string key, MainForm form)
    {
        while (true)
        {
            try
            {
                using var pipe = new NamedPipeServerStream(key, PipeDirection.In, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
                await pipe.WaitForConnectionAsync();
                using var cts = new CancellationTokenSource(3000);
                var files = await JsonSerializer.DeserializeAsync<string[]>(pipe, cancellationToken: cts.Token) ?? [];
                form.OpenFromOutside(files);
            }
            catch (Exception e) when (e is IOException or JsonException or OperationCanceledException) { await Task.Delay(200); }
        }
    }
}
