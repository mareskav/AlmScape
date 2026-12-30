# AlmScape

[English](README.md) · **Čeština** · [Deutsch](README.de.md) · [Español](README.es.md) · [Français](README.fr.md) · [Polski](README.pl.md)

Živá tapeta pro Windows: Alpy, Vysoké Tatry a České středohoří za ikonami na ploše, s denní dobou, počasím a ročním obdobím, jaké právě jsou.

![AlmScape: Zugspitze, Matterhorn, Fuji, Oirase, Kelingking, Portland Head, Kinderdijk, Watzmann](docs/images/demo.webp)

[Pustit 20s video (MP4)](docs/images/almscape.mp4)

## Instalace

1. Otevři [Releases](https://github.com/mareskav/AlmScape/releases/latest) a stáhni `AlmScape-Setup-<verze>-x64.exe` (většina počítačů) nebo `...-arm64.exe` (Snapdragon).
2. Spusť ho. Instaluje jen pro tvůj účet, nepotřebuje práva správce ani .NET.
3. AlmScape se objeví v oznamovací oblasti u hodin.

Soubory nejsou digitálně podepsané, takže Windows SmartScreen může při prvním spuštění varovat (**Další informace → Přesto spustit**).

Je potřeba Windows 11 (s WebView2), x64 nebo ARM64. Verze pro Linux ani macOS není.

## Návody

Všechno najdeš v okně **Nastavení…**, které otevřeš z nabídky ikony u hodin. Změny platí hned. Pozadí Eibsee je součástí programu, ostatní se stáhnou z GitHubu (1 až 2,5 MB), až si je vybereš.

### Vybrat pozadí

Na kartě **Pozadí** zvol stát a potom obrázek. S více monitory si nahoře nejdřív vyber monitor; každý může mít jiné pozadí. Totéž jde přímo z nabídky ikony: **Pozadí → stát → místo**. Pozadí můžeš v okně označit hvězdičkou; nabídka pak ukazuje jen označená a to právě zobrazené. Volba **Střídat pozadí** ho tam umí po hodině nebo po dni posouvat na další.

### Nastavit svou polohu

Podle polohy se řídí Slunce, Měsíc, hvězdy a počasí. Na kartě **Poloha** buď vyhledej město, nebo použij **Použít moji polohu**, nebo napiš souřadnice. Na notebooku, se kterým cestuješ, zapni **Průběžně sledovat polohu tohoto počítače**.

### Denní doba, roční období a počasí

Na kartě **Čas a počasí** nech vše automaticky, nebo si vyber vlastní čas, období či druh počasí. Tam také zvolíš **Zdroj počasí**.

- **Slunce a Měsíc na každém pozadí** ukáže Slunce i Měsíc i tam, kde by na skutečné obloze vidět nebyly.
- **Zamrzání jezer podle teploty v jejich místě**: vypnuto zamrzají podle teploty u tebe, zapnuto podle teploty u jezera na obrázku. Bez živého počasí nebo ve zvoleném ročním období rozhoduje období.
- **Mlha a mraky podle počasí v místě pozadí** vezme mlhu a mraky z místa na obrázku místo z tvého.

### Karta s předpovědí

Na kartě **Karta s předpovědí** vyber roh obrazovky, zda ukazuje hodiny nebo dny dopředu, velikost a průhlednost.

**Čidla TMEP:** zapni **Zobrazovat hodnoty senzorů z tmep.cz** a vlož adresu JSON exportu čidla z tmep.cz (pro tlak a CO₂ přidej na konec `&extended=1`). Adresy zůstávají jen v počítači.

### Když je počítač pomalý nebo na baterii

Na kartě **Kvalita a efekty** sniž kvalitu, vypni jednotlivé efekty nebo zapni nižší kvalitu na baterii. Tapeta se sama zastaví, když plochu zakrývají okna, je zamčeno nebo vypnutý displej. Efekt **Opar** vypne i převalující se mraky.

### Spouštění, aktualizace a odinstalace

Na kartě **Program** zapneš spouštění s Windows, kontrolu aktualizací a zvolíš jazyk. Nainstalovaná kopie se aktualizuje sama (vypneš na kartě **Program**); u přenosné ukonči AlmScape a vyměň exe. Odinstalace: **Nainstalované aplikace** v Nastavení Windows; nastavení a log zůstávají v `%LOCALAPPDATA%\AlmScape`.

### Když něco nefunguje

- **Tapeta se nezobrazí:** podívej se do logu (**Program → Záznam**) a zkontroluj, že je nainstalovaný WebView2 Runtime.
- **Počasí „zatím bez dat“:** zkontroluj připojení a zdroj počasí; aplikace to za chvíli zkusí znovu.
- **Po aktualizaci Windows zmizela:** tapeta využívá nezdokumentované chování Průzkumníka, zkus novější verzi.

## Soukromí a licence

Na počasí se posílá jen poloha zaokrouhlená na 0,1° (asi 10 km). Hledání místa odešle napsaný název, aplikace si dohledá jméno tvé polohy a jednou denně se zeptá GitHubu na novou verzi. Pozadí, které si vybereš poprvé, se stáhne z GitHubu. Žádný účet, žádná telemetrie. Kód je pod licencí MIT.

## Pro pokročilé a vývojáře

Podrobný popis (anglicky):

- [Všechny volby v souboru nastavení](README.md#settings-file)
- [Přesně co se kam posílá](README.md#requests)
- [Sestavení ze zdrojových kódů](docs/BUILDING.md)
- [Licence dat a modelů](THIRD-PARTY-NOTICES.md)
