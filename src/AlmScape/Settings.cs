using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace AlmScape;

/// <summary>User settings, kept outside the repository in %LOCALAPPDATA%\AlmScape.</summary>
internal sealed class Settings
{
    // A neutral default in the Bavarian Alps, not anybody's home.
    public double Latitude { get; set; } = 47.5;
    public double Longitude { get; set; } = 11.0;
    // The name of the place, and the coordinates it was found for.
    public string PlaceName { get; set; } = "";
    public string PlaceFor { get; set; } = "";
    public string View { get; set; } = "eibsee";
    public string Weather { get; set; } = "live";
    public string TimeOfDay { get; set; } = "auto"; // or a name from the tray menu, or "HH:mm"
    public string Season { get; set; } = "auto";
    public string Quality { get; set; } = "balanced";
    public bool LowerOnBattery { get; set; } = true;
    public int Fps { get; set; } = 24;              // with Quality "custom"
    public double RenderScale { get; set; } = 0.75; // with Quality "custom"
    public bool Reflections { get; set; } = true;
    public bool Precipitation { get; set; } = true;
    public bool Mist { get; set; } = true;
    public bool Lightning { get; set; } = true;
    // Views that differ from View on a monitor, by device name.
    public Dictionary<string, string> MonitorViews { get; set; } = [];
    public double PauseWhenCovered { get; set; } = 0.95;

    [JsonIgnore]
    public string Coordinates => string.Create(CultureInfo.InvariantCulture, $"{Latitude}, {Longitude}");

    /// <summary>The place name, unless the coordinates have changed since.</summary>
    [JsonIgnore]
    public string? Place => PlaceFor == Coordinates && PlaceName.Length > 0 ? PlaceName : null;

    public void SetPlace(string name) => (PlaceName, PlaceFor) = (name, Coordinates);

    public string ViewFor(string monitor) => MonitorViews.GetValueOrDefault(monitor, View);

    public static readonly string Folder = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AlmScape");

    public static readonly string FilePath = Path.Combine(Folder, "settings.json");

    private static readonly JsonSerializerOptions Json = new() { WriteIndented = true };

    public static Settings Load()
    {
        Directory.CreateDirectory(Folder);
        try
        {
            if (File.Exists(FilePath))
                return JsonSerializer.Deserialize<Settings>(File.ReadAllText(FilePath)) ?? new Settings();

            var defaults = new Settings();
            File.WriteAllText(FilePath, JsonSerializer.Serialize(defaults, Json));
            return defaults;
        }
        catch (Exception error) when (error is IOException or JsonException or UnauthorizedAccessException)
        {
            Log.Write($"settings: {error.Message}; using defaults");
            return new Settings();
        }
    }

    public void Save()
    {
        try
        {
            File.WriteAllText(FilePath, JsonSerializer.Serialize(this, Json));
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            Log.Write($"settings: {error.Message}");
        }
    }
}
