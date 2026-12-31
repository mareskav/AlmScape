global using static AlmScape.Texts;
using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;

namespace AlmScape;

/// <summary>
/// What the program says, in the language chosen. The English text is the key, so the code reads as before and a
/// missing translation shows in English. tests/texts.test.mjs checks that none is missing.
/// </summary>
internal static class Texts
{
    public static readonly (string Id, string Name)[] Languages = [("auto", "Automatic"), ("en", "English"), ("cs", "Čeština"),
        ("de", "Deutsch"), ("es", "Español"), ("fr", "Français"), ("pl", "Polski")];

    private static Settings? _settings;

    public static void Use(Settings settings) => _settings = settings;

    /// <summary>The language chosen, or that of Windows: two letters, for the program and the place names.</summary>
    public static string Language => _settings?.Language is { } chosen && chosen != "auto"
        ? chosen
        : CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;

    /// <summary>All translations of the language chosen, for the settings page.</summary>
    public static IReadOnlyDictionary<string, string> Words => Of(Language);

    /// <summary>The README on GitHub in the program's language, or the English one.</summary>
    public static string Readme => "https://github.com/mareskav/AlmScape/blob/main/README" +
        (Language != "en" && Languages.Any(language => language.Id == Language) ? $".{Language}" : "") + ".md";

    /// <summary>The part of the README about what reports carry.</summary>
    public static string Privacy => Readme + "#reports";

    public static string T(string english) => Of(Language).GetValueOrDefault(english, english);

    public static string T(string english, params object[] values) => string.Format(CultureInfo.CurrentCulture, T(english), values);

    private static readonly ConcurrentDictionary<string, Dictionary<string, string>> Loaded = new();

    // Each language is a file of its own in lang/, inside the program; English needs none.
    private static Dictionary<string, string> Of(string language) => Loaded.GetOrAdd(language, id =>
    {
        using var file = typeof(Texts).Assembly.GetManifestResourceStream($"lang/{id}.json");
        return file is null ? [] : JsonSerializer.Deserialize<Dictionary<string, string>>(file)!;
    });
}
