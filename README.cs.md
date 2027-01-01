# AlmScape

[English](README.md) · **Čeština** · [Deutsch](README.de.md) · [Español](README.es.md) · [Français](README.fr.md) · [Polski](README.pl.md)

Živá tapeta pro Windows: Alpy, Vysoké Tatry a České středohoří za ikonami na ploše, s denní dobou, počasím a ročním obdobím, jaké právě jsou.

![AlmScape: Zugspitze, Matterhorn, Fuji, Oirase, Kelingking, Portland Head, Kinderdijk, Watzmann](docs/images/demo.webp)

[Pustit 20s video (MP4)](docs/images/almscape.mp4)

## Instalace

1. Otevři [Releases](https://github.com/mareskav/AlmScape/releases/latest) a stáhni `AlmScape-Setup-<verze>-x64.exe` (většina počítačů) nebo `...-arm64.exe` (Snapdragon).
2. Spusť ho. Instaluje jen pro tvůj účet, nepotřebuje práva správce ani .NET.
3. AlmScape se objeví v oznamovací oblasti u hodin a po prvním spuštění se otevře krátký průvodce: co se ti líbí, kde jsi a zda ukazovat kartu s předpovědí. Znovu ho spustíš na kartě **Program** v Nastavení. Kartu s předpovědí tam můžeš i přetáhnout myší.

Soubory nejsou digitálně podepsané, takže Windows SmartScreen může při prvním spuštění varovat (**Další informace → Přesto spustit**).
Podepisování se teprve zařizuje, dosud vydané soubory podepsané nejsou: [Code signing policy](README.md#code-signing-policy).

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

Na počasí se posílá jen poloha zaokrouhlená na 0,1° (asi 10 km). Hledání místa odešle napsaný název, aplikace si dohledá jméno tvé polohy a jednou denně se zeptá GitHubu na novou verzi. Pozadí, které si vybereš poprvé, se stáhne z GitHubu. Žádný účet. Kód je pod licencí MIT.

<a id="reports"></a>

### Hlášení o provozu a chybách

AlmScape se jednou zeptá, jestli smí posílat hlášení. Dokud neřekneš ano, nic se pro ně nesbírá ani neposílá, a na
kartě **Program** je můžeš kdykoli vypnout.

- Jednou denně, po deseti minutách kreslení: verze AlmScape, typ procesoru, sestavení Windows a jazyk; grafická karta,
  počet monitorů a třída obrazovky; pozadí, kvalita, provoz na baterii, snímky za sekundu (cílové a skutečné), podíl procesoru, paměť a čas
  na snímek; a jestli je to první hlášení dne, týdne, měsíce nebo vůbec.
- Po selhání: verze, typ procesoru a sestavení Windows, druh chyby a její kód, krátký text bez cest, adres a jmen a
  názvy vlastních metod AlmScape.

Hlášení neobsahuje jméno, polohu ani identifikátor počítače, takže ho nejde zpětně dohledat, ukázat ani na žádost
smazat. **Zobrazit poslední hlášení** na kartě **Program** ukáže přesně to, co se odeslalo.

Data slouží k opravám chyb a ke zjištění, které verze, grafické karty a pozadí potřebují práci. Odpovídá za ně autor
AlmScape: [almscape@mareska.xyz](mailto:almscape@mareska.xyz). Zpracovává je Cloudflare (Worker a databáze, kód je v
[server/reports](server/reports)), uchovávají se 90 dní a potom jen jako měsíční součty. Cloudflare si ve svých
statistikách provozu zaznamenává adresu, odkud požadavek přišel, a ze záloh databáze lze smazané záznamy ještě několik
dní obnovit.

## Pro pokročilé a vývojáře

Podrobný popis (anglicky):

- [Všechny volby v souboru nastavení](README.md#settings-file)
- [Přesně co se kam posílá](README.md#requests)
- [Sestavení ze zdrojových kódů](docs/BUILDING.md)
- [Licence dat a modelů](THIRD-PARTY-NOTICES.md)
