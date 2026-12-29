global using static AlmScape.Texts;
using System.Globalization;

namespace AlmScape;

/// <summary>
/// What the program says, in English or Czech. The English text is the key, so the code reads as before and a
/// missing translation shows in English. tests/texts.test.mjs checks that none is missing.
/// </summary>
internal static class Texts
{
    public static readonly (string Id, string Name)[] Languages = [("auto", "Automatic"), ("en", "English"), ("cs", "Čeština")];

    private static Settings? _settings;

    public static void Use(Settings settings) => _settings = settings;

    /// <summary>The language chosen, or that of Windows: two letters, for the program and the place names.</summary>
    public static string Language => _settings?.Language is { } chosen && chosen != "auto"
        ? chosen
        : CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;

    public static string T(string english) => Language == "cs" && Czech.TryGetValue(english, out var czech) ? czech : english;

    public static string T(string english, params object[] values) => string.Format(CultureInfo.CurrentCulture, T(english), values);

    private static readonly Dictionary<string, string> Czech = new()
    {
        ["Download AlmScape {0}…"] = "Stáhnout AlmScape {0}…",
        ["View"] = "Pohled",
        ["View: different on each monitor"] = "Pohled: na každém monitoru jiný",
        ["All monitors"] = "Všechny monitory",
        ["Monitor {0} ({1} × {2})"] = "Monitor {0} ({1} × {2})",
        ["Monitor {0} ({1} × {2}, main)"] = "Monitor {0} ({1} × {2}, hlavní)",
        ["Location: {0}…"] = "Poloha: {0}…",
        ["Time of day"] = "Denní doba",
        ["Clock time"] = "Přesný čas",
        ["Season"] = "Roční období",
        ["Weather"] = "Počasí",
        ["Weather: Live (no report yet)"] = "Počasí: Živé (zatím bez dat)",
        ["Weather source"] = "Zdroj počasí",
        ["Key and own source…"] = "Klíč a vlastní zdroj…",
        ["Forecast card"] = "Karta s předpovědí",
        ["Forecast on the card"] = "Předpověď na kartě",
        ["Hours and five days"] = "Hodiny a pět dní",
        ["A day, hour by hour"] = "Den po hodinách",
        ["Five days"] = "Pět dní",
        ["TMEP sensors on the card…"] = "Čidla TMEP na kartě…",
        ["Quality"] = "Kvalita",
        ["Quality: Low (on battery)"] = "Kvalita: Nízká (na baterii)",
        ["Low while on battery"] = "Na baterii nízká",
        ["Effects"] = "Efekty",
        ["Water reflections"] = "Odrazy ve vodě",
        ["Rain and snow"] = "Déšť a sníh",
        ["Mist"] = "Opar",
        ["Lightning"] = "Blesky",
        ["Birds"] = "Ptáci",
        ["Moving trees"] = "Pohyb stromů",
        ["Sun and Moon on every view"] = "Slunce a Měsíc v každém pohledu",
        ["Pause"] = "Pozastavit",
        ["Start with Windows"] = "Spouštět s Windows",
        ["More"] = "Další",
        ["Language"] = "Jazyk (Language)",
        ["Look up place names"] = "Dohledávat názvy míst",
        ["Check for updates"] = "Kontrolovat aktualizace",
        ["Edit settings file"] = "Upravit soubor s nastavením",
        ["Log"] = "Záznam (log)",
        ["Licences"] = "Licence",
        ["Exit"] = "Ukončit",
        ["Automatic"] = "Automaticky",
        ["Dawn"] = "Svítání",
        ["Morning"] = "Ráno",
        ["Noon"] = "Poledne",
        ["Afternoon"] = "Odpoledne",
        ["Sunset"] = "Západ slunce",
        ["Night"] = "Noc",
        ["Off"] = "Vypnuto",
        ["Top left"] = "Vlevo nahoře",
        ["Top right"] = "Vpravo nahoře",
        ["Bottom left"] = "Vlevo dole",
        ["Bottom right"] = "Vpravo dole",
        ["Spring"] = "Jaro",
        ["Summer"] = "Léto",
        ["Autumn"] = "Podzim",
        ["Winter"] = "Zima",
        ["Live"] = "Živé",
        ["Clear"] = "Jasno",
        ["Cloudy"] = "Oblačno",
        ["Overcast"] = "Zataženo",
        ["Fog"] = "Mlha",
        ["Rain"] = "Déšť",
        ["Snow"] = "Sníh",
        ["Thunderstorm"] = "Bouřka",
        ["OpenWeatherMap (own key)"] = "OpenWeatherMap (vlastní klíč)",
        ["Own source"] = "Vlastní zdroj",
        ["Low (15 fps, half resolution)"] = "Nízká (15 fps, poloviční rozlišení)",
        ["Balanced (24 fps, 75 % resolution)"] = "Vyvážená (24 fps, 75 % rozlišení)",
        ["High (30 fps, full resolution)"] = "Vysoká (30 fps, plné rozlišení)",
        ["Custom (settings file)"] = "Vlastní (soubor s nastavením)",
        ["Watzmann from Ramsau"] = "Watzmann z Ramsau",
        ["Zugspitze from the Eibsee"] = "Zugspitze od jezera Eibsee",
        ["Mont Blanc from Lac Blanc"] = "Mont Blanc od jezera Lac Blanc",
        ["Matterhorn from the Riffelsee"] = "Matterhorn od jezera Riffelsee",
        ["Eiger, Mönch and Jungfrau from the Männlichen"] = "Eiger, Mönch a Jungfrau z Männlichenu",
        ["Dachstein above the Hallstätter See"] = "Dachstein nad Halštatským jezerem",
        ["Blüemlisalp above the Oeschinensee"] = "Blüemlisalp nad jezerem Oeschinensee",
        ["Bavarian Alps"] = "Bavorské Alpy",
        ["Cancel"] = "Zrušit",
        ["Search"] = "Hledat",
        ["AlmScape location"] = "AlmScape – poloha",
        ["Town or place"] = "Město nebo místo",
        ["Keep following this computer's location"] = "Průběžně sledovat polohu tohoto počítače",
        ["Use my location"] = "Použít moji polohu",
        ["GPS latitude, longitude, for example 47.4212, 10.9853"] = "GPS šířka a délka, například 47.4212, 10.9853",
        ["Place names: GeoNames, © OpenStreetMap contributors"] = "Názvy míst: GeoNames, © přispěvatelé OpenStreetMap",
        ["Location: {0}"] = "Poloha: {0}",
        ["Location: at these coordinates"] = "Poloha: na těchto souřadnicích",
        ["Nothing found."] = "Nic nenalezeno.",
        ["Windows does not allow it. Turn on location access for desktop apps, then try again."] = "Windows to nedovolují. Zapni přístup k poloze pro desktopové aplikace a zkus to znovu.",
        ["That did not work, see the log."] = "Nepovedlo se, podrobnosti jsou v logu.",
        ["Enter two numbers: latitude -90 to 90, longitude -180 to 180."] = "Zadej dvě čísla: šířku -90 až 90 a délku -180 až 180.",
        ["AlmScape weather sources"] = "AlmScape – zdroje počasí",
        ["OpenWeatherMap API key"] = "API klíč pro OpenWeatherMap",
        ["Address of an own source that answers like Open-Meteo, starting with https:// or http://"] = "Adresa vlastního zdroje, který odpovídá jako Open-Meteo, začíná https:// nebo http://",
        ["{latitude}, {longitude} and {key} in the address are filled in."] = "{latitude}, {longitude} a {key} se v adrese doplní.",
        ["Its key, if it wants one"] = "Jeho klíč, pokud ho chce",
        ["Keys are stored encrypted for your Windows account."] = "Klíče se ukládají zašifrované pro tvůj účet Windows.",
        ["AlmScape TMEP sensors"] = "AlmScape – čidla TMEP",
        ["Address of the JSON export of a sensor, one on each line, starting with https:// or http://"] = "Adresa JSON exportu čidla, každá na samostatném řádku, začíná https:// nebo http://",
        ["Shown on the forecast card. The addresses stay in the settings file on this computer."] = "Zobrazí se na kartě s předpovědí. Adresy zůstávají v souboru s nastavením v tomto počítači.",
        ["AlmScape {0} is available. Click here to download it."] = "Je k dispozici AlmScape {0}. Kliknutím ho stáhneš.",
        ["The menu of this icon has the views and settings. Click here to set your location."] = "V nabídce této ikony jsou pohledy a nastavení. Kliknutím nastavíš svou polohu.",
        ["The settings file has a mistake in it and is not used. Click here for the log."] = "V souboru s nastavením je chyba a nepoužívá se. Kliknutím otevřeš log.",
        ["Could not start the wallpaper. Click here for the log."] = "Tapetu se nepodařilo spustit. Kliknutím otevřeš log.",
        ["(paused)"] = "(pozastaveno)",
        ["AlmScape is already running. Its icon is in the notification area of the taskbar."] = "AlmScape už běží. Jeho ikona je v oznamovací oblasti na hlavním panelu.",
        ["To start another version, choose Exit in the menu of that icon first."] = "Jinou verzi spustíš, když nejdřív v nabídce té ikony zvolíš Ukončit.",
    };
}
