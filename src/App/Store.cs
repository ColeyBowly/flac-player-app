using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Faceplate.App;

/// <summary>Files on disk. Settings live in Roaming, anything that can be rebuilt lives in Local.</summary>
static class Store
{
    internal static readonly string? Override = Environment.GetEnvironmentVariable("FACEPLATE_DATA");
    public static readonly string Data = Directory.CreateDirectory(Override ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Faceplate")).FullName;
    public static readonly string Cache = Directory.CreateDirectory(Override != null ? Path.Combine(Override, "cache") : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Faceplate")).FullName;
    public static string CacheDir(string name) => Directory.CreateDirectory(Path.Combine(Cache, name)).FullName;

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter() },
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        NumberHandling = JsonNumberHandling.AllowReadingFromString,
    };

    public static T Load<T>(string name) where T : new()
    {
        var path = Path.Combine(Data, name);
        if (!File.Exists(path)) return new T();
        try { using var s = File.OpenRead(path); return JsonSerializer.Deserialize<T>(s, Json) ?? new T(); }
        catch (Exception e) when (e is JsonException or IOException)
        {
            Log(e);
            try { File.Copy(path, path + ".bad", true); } catch (IOException) { }
            return new T();
        }
    }

    public static void Save<T>(string name, T value)
    {
        try
        {
            var path = Path.Combine(Data, name);
            using (var s = File.Create(path + ".tmp")) JsonSerializer.Serialize(s, value, Json);
            File.Move(path + ".tmp", path, true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Log(e); }
    }

    static readonly Lock LogLock = new();
    public static void Log(object? e)
    {
        try
        {
            lock (LogLock)
            {
                var p = Path.Combine(Cache, "log.txt");
                if (File.Exists(p) && new FileInfo(p).Length > 1_000_000) File.Delete(p);
                File.AppendAllText(p, $"{DateTime.Now:s} {e}\n");
            }
        }
        catch (IOException) { }
    }
}
