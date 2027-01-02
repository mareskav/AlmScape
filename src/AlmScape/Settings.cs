using System.Globalization;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace AlmScape;

/// <summary>User settings, kept outside the repository in %LOCALAPPDATA%\AlmScape.</summary>
internal sealed partial class Settings
{
    // A neutral default in the Bavarian Alps, not anybody's home.
    public string Language { get; set; } = "auto";   // of Texts.Languages
    public double Latitude { get; set; } = 47.5;
    public double Longitude { get; set; } = 11.0;
    // The name of the place, empty when it has none, and the coordinates it was looked up for.
    // The default is named here, so that new installations do not all ask for the same name.
    public string PlaceName { get; set; } = "Bavarian Alps";
    public string PlaceFor { get; set; } = "47.5, 11";
    public bool LookUpPlaceNames { get; set; } = true; // asks OpenStreetMap's Nominatim
    public bool FollowLocation { get; set; }           // asks Windows where the computer is, every few minutes
    /// <summary>Notify about weather warnings of ČHMÚ or MeteoAlarm; off, as in Czechia it sends the location to ČÚZK.</summary>
    public bool Warnings { get; set; }
    public string WarningSource { get; set; } = "auto"; // or "openweathermap", of WarningSources
    public bool CheckForUpdates { get; set; } = true; // asks GitHub for the latest release
    public bool AutoUpdate { get; set; } = true;      // downloads and installs it, if the installer put this copy here
    public bool AutoUpdateAsked { get; set; }
    public bool? Reports { get; set; }                // usage and failure reports: null until the user has answered
    public int ReportsTerms { get; set; }             // what of them was agreed to, see Reports.Terms
    public string? UpdateTried { get; set; }          // the version last installed by itself
    public string? LastVersion { get; set; }          // the version that ran last, to tell of an update
    public string View { get; set; } = "eibsee";
    public string Weather { get; set; } = "live";
    public string TimeOfDay { get; set; } = "auto"; // or another of TimesOfDay, or "HH:mm"
    public string Season { get; set; } = "auto";
    public string ForecastCard { get; set; } = "off";  // or the corner of Corners it stands in
    public double[]? CardOffset { get; set; }          // dragged: from that corner's edges, as shares of the screen
    public int CardTransparency { get; set; } = 15; // of the card's background, in percent
    public int CardSize { get; set; } = 85;         // of the forecast card and its text, in percent
    public string ForecastView { get; set; } = "hours-5"; // how far ahead the card looks, of ForecastViews
    public string Provider { get; set; } = "open-meteo"; // whose weather, of WeatherService.Providers
    public string OpenWeatherMapKey { get; set; } = "";  // encrypted, see Secret
    public string CustomAddress { get; set; } = "";      // of a source answering like Open-Meteo
    public string CustomKey { get; set; } = "";          // encrypted, fills {key} in that address
    public List<string> TmepSensors { get; set; } = []; // addresses of their JSON exports, shown on the forecast card
    public bool? Tmep { get; set; }                     // the switch of the sensors, as long as untouched on if there are any
    [JsonIgnore]
    public bool UsesTmep => Tmep ?? TmepSensors.Count > 0;
    public string Quality { get; set; } = "balanced";
    public bool LowerOnBattery { get; set; } = true;
    public int Fps { get; set; } = 24;              // with Quality "custom"
    public double RenderScale { get; set; } = 0.75; // with Quality "custom"
    public bool Reflections { get; set; } = true;
    public bool Precipitation { get; set; } = true;
    public bool Mist { get; set; } = true;
    public bool Lightning { get; set; } = true;
    public bool Birds { get; set; } = true;
    public bool Deer { get; set; } = true;
    // What the card shows of each TMEP sensor, if the sensor measures it.
    public bool SensorTemperature { get; set; } = true;
    public bool SensorHumidity { get; set; } = true;
    public bool SensorPressure { get; set; } = true;
    public bool SensorCo2 { get; set; } = true;
    public bool MovingTrees { get; set; } = true;
    public bool SunAndMoonOnEveryView { get; set; }   // wherever they really are
    public bool IceAtTheView { get; set; }            // lakes freeze by the weather there, not where the user is
    public bool CloudsAtTheView { get; set; }         // fog and clouds by the weather there, too
    // Views that differ from View on a monitor, by device name.
    public Dictionary<string, string> MonitorViews { get; set; } = [];
    // Starred in the settings window; when there are some, the tray menu offers only these.
    public List<string> Favourites { get; set; } = [];
    public double PauseWhenCovered { get; set; } = 0.95;
    public string Rotation { get; set; } = "off";  // how often View moves on, of Rotations
    public string RotatedIn { get; set; } = "";    // the hour or day View was last moved on, or left, in

    public static readonly (string Id, string Name)[] TimesOfDay =
    [
        ("auto", "Automatic"), ("dawn", "Dawn"), ("morning", "Morning"), ("noon", "Noon"),
        ("afternoon", "Afternoon"), ("sunset", "Sunset"), ("night", "Night"),
    ];

    public static readonly (string Id, string Name)[] Rotations =
    [
        ("off", "Off"), ("hour", "Every hour"), ("day", "Every day"),
    ];

    public static readonly (string Id, string Name)[] ForecastViews =
    [
        ("hours-3", "3 hours"), ("hours-4", "4 hours"), ("hours-5", "5 hours"),
        ("days-3", "3 days"), ("days-4", "4 days"), ("days-5", "5 days"),
    ];

    public static readonly (string Id, string Name)[] Corners =
    [
        ("off", "Off"), ("top-left", "Top left"), ("top-right", "Top right"),
        ("bottom-left", "Bottom left"), ("bottom-right", "Bottom right"),
    ];

    public static readonly (string Id, string Name)[] WarningSources =
    [
        ("auto", "Automatic"), ("openweathermap", "OpenWeatherMap (own key)"),
    ];

    public static readonly (string Id, string Name)[] Seasons =
    [
        ("auto", "Automatic"), ("spring", "Spring"), ("summer", "Summer"), ("autumn", "Autumn"), ("winter", "Winter"),
    ];

    /// <summary>There was no settings file before this start.</summary>
    [JsonIgnore]
    public bool FirstRun { get; private init; }

    /// <summary>The settings file could not be understood when it was last read.</summary>
    [JsonIgnore]
    public bool Broken { get; private set; }

    [JsonIgnore]
    public string Coordinates => string.Create(CultureInfo.InvariantCulture, $"{Latitude}, {Longitude}");

    /// <summary>The place name, unless the coordinates have changed since.</summary>
    [JsonIgnore]
    public string? Place => PlaceKnown && PlaceName.Length > 0 ? PlaceName : null;

    /// <summary>The coordinates have been looked up, even if they turned out to have no name.</summary>
    [JsonIgnore]
    public bool PlaceKnown => PlaceFor == Coordinates;

    public void SetPlace(string name) => (PlaceName, PlaceFor) = (name, Coordinates);

    public string ViewFor(string monitor) => MonitorViews.GetValueOrDefault(monitor, View);

    private static readonly string Unpackaged = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AlmScape");

    // A package's writes to AppData are redirected where Notepad, say, does not look; its own folder is a real one.
    public static readonly string Folder = Package.Is
        ? Windows.Storage.ApplicationData.Current.LocalFolder.Path
        : Unpackaged;

    public static readonly string FilePath = Path.Combine(Folder, "settings.json");

    /// <summary>A copy of a file with a mistake in it, because the next change from the menu replaces the file.</summary>
    public static readonly string BrokenPath = Path.Combine(Folder, "settings.broken.json");

    private static readonly JsonSerializerOptions Json = new()
    {
        WriteIndented = true,
        AllowTrailingCommas = true,
        ReadCommentHandling = JsonCommentHandling.Skip,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping, // Keeps place names readable in the file.
    };

    // When the file as last read or written here was changed; default before that.
    private DateTime _seen;

    public static Settings Load()
    {
        Directory.CreateDirectory(Folder);
        // Somebody coming from the installed copy keeps their choices.
        var before = Path.Combine(Unpackaged, "settings.json");
        if (Package.Is && !File.Exists(FilePath) && File.Exists(before)) File.Copy(before, FilePath);
        var settings = new Settings { FirstRun = !File.Exists(FilePath) };
        if (settings.FirstRun) settings.Save();
        else settings.Refresh();
        return settings;
    }

    /// <summary>Reads the file again if somebody else has changed it. False when there is nothing new.</summary>
    public bool Refresh()
    {
        try
        {
            if (!File.Exists(FilePath)) return false;
            var written = File.GetLastWriteTimeUtc(FilePath);
            if (written == _seen) return false;
            // An editor may still be writing it.
            if (_seen != default && DateTime.UtcNow - written is { Ticks: > 0 } age && age < TimeSpan.FromSeconds(1)) return false;

            var text = File.ReadAllText(FilePath);
            try
            {
                CopyFrom(JsonSerializer.Deserialize<Settings>(text, Json) ?? new Settings());
                Broken = false;
            }
            catch (JsonException error)
            {
                Log.Write($"settings: {error.Message}; not used, copied to {Path.GetFileName(BrokenPath)}");
                File.WriteAllText(BrokenPath, text);
                Broken = true;
            }
            _seen = written;
            return true;
        }
        // Locked by an editor: the next tick tries again.
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    private void CopyFrom(Settings other)
    {
        other.Normalise();
        foreach (var property in typeof(Settings).GetProperties())
            if (property.GetSetMethod() is not null) property.SetValue(this, property.GetValue(other));
    }

    /// <summary>Replaces what a hand-edited file can get wrong: nulls, unknown names, numbers out of range.</summary>
    private void Normalise()
    {
        var defaults = new Settings();
        Language = Known(Language, Texts.Languages, defaults.Language);
        Latitude = Math.Clamp(Latitude, -90, 90);
        Longitude = Math.Clamp(Longitude, -180, 180);
        PlaceName ??= "";
        PlaceFor ??= "";
        View = Known(View, Views.All.Select(view => (view.Id, view.Name)), defaults.View);
        Weather = Known(Weather, WeatherService.Modes, defaults.Weather);
        if (!IsClock(TimeOfDay)) TimeOfDay = Known(TimeOfDay, TimesOfDay, defaults.TimeOfDay);
        Season = Known(Season, Seasons, defaults.Season);
        ForecastCard = Known(ForecastCard, Corners, defaults.ForecastCard);
        CardOffset = CardOffset is [var x, var y] ? [Math.Clamp(x, 0, 1), Math.Clamp(y, 0, 1)] : null;
        CardTransparency = Math.Clamp(CardTransparency, 0, 100);
        CardSize = Math.Clamp(CardSize, 60, 140);
        ForecastView = Known(ForecastView, ForecastViews, defaults.ForecastView);
        Rotation = Known(Rotation, Rotations, defaults.Rotation);
        RotatedIn ??= "";
        Quality = Known(Quality, AlmScape.Quality.Levels, defaults.Quality);
        Fps = Math.Clamp(Fps, 1, 60);
        RenderScale = Math.Clamp(RenderScale, 0.25, 1);
        PauseWhenCovered = Math.Clamp(PauseWhenCovered, 0.05, 1);
        Provider = Known(Provider, WeatherService.Providers, defaults.Provider);
        WarningSource = Known(WarningSource, WarningSources, defaults.WarningSource);
        OpenWeatherMapKey ??= "";
        CustomKey ??= "";
        CustomAddress = IsAddress(CustomAddress) ? CustomAddress : "";
        TmepSensors = [.. (TmepSensors ?? []).Where(IsAddress)];
        MonitorViews = (MonitorViews ?? []).Where(pair => Views.All.Any(view => view.Id == pair.Value)).ToDictionary();
        Favourites = [.. (Favourites ?? []).Where(id => Views.All.Any(view => view.Id == id)).Distinct()];
    }

    /// <summary>
    /// Moves View on when a new hour or day has begun: through the starred views, or all while none is starred.
    /// A view picked by hand stays until the next one. True when there is something to save.
    /// </summary>
    public bool Rotate(DateTime now)
    {
        var period = Rotation == "off" ? ""
            : now.ToString(Rotation == "hour" ? "yyyy-MM-dd HH" : "yyyy-MM-dd", CultureInfo.InvariantCulture);
        if (period == RotatedIn) return false;
        // Just switched on, or the interval changed: the view shown has its whole turn first.
        if (period.Length > 0 && period.Length == RotatedIn.Length)
        {
            var all = Views.All.Select(view => view.Id).ToList();
            var at = all.IndexOf(View);
            View = Enumerable.Range(1, all.Count).Select(step => all[(at + step) % all.Count])
                .First(id => Favourites.Count == 0 || Favourites.Contains(id));
        }
        RotatedIn = period;
        return true;
    }

    private static string Known(string? id, IEnumerable<(string Id, string Name)> choices, string fallback)
    {
        if (choices.Any(choice => choice.Id == id)) return id!;
        Log.Write($"settings: \"{id}\" is not known, using \"{fallback}\"");
        return fallback;
    }

    public static bool IsAddress(string? text) =>
        Uri.TryCreate(text, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp);

    /// <summary>Accepts what maps copy, "47.42, 10.98", and decimal commas, "47,42; 10,98".</summary>
    public static bool TryParseCoordinates(string text, out double latitude, out double longitude)
    {
        latitude = longitude = 0;
        var match = CoordinatePair().Match(text);
        return match.Success
            && TryNumber(match.Groups[1].Value, 90, out latitude)
            && TryNumber(match.Groups[2].Value, 180, out longitude);
    }

    private static bool TryNumber(string text, double limit, out double value) =>
        double.TryParse(text.Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out value)
        && Math.Abs(value) <= limit;

    [GeneratedRegex(@"^\s*([+-]?\d+(?:[.,]\d+)?)(?:\s*[,;]\s*|\s+)([+-]?\d+(?:[.,]\d+)?)\s*$")]
    private static partial Regex CoordinatePair();

    /// <summary>A clock time as the renderer takes it, such as 7:05 or 17:30.</summary>
    public static bool IsClock(string? time) =>
        TimeOnly.TryParseExact(time, ["H:mm", "HH:mm"], CultureInfo.InvariantCulture, DateTimeStyles.None, out _);

    public bool Save()
    {
        try
        {
            // Never replace a file that could not be read yet.
            if (_seen == default && !FirstRun) return false;
            // Through a second file, so that a crash cannot leave half of it.
            var temporary = FilePath + ".new";
            File.WriteAllText(temporary, JsonSerializer.Serialize(this, Json));
            File.Move(temporary, FilePath, overwrite: true);
            _seen = File.GetLastWriteTimeUtc(FilePath);
            return true;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            Log.Write($"settings: {error.Message}");
            return false;
        }
    }
}
