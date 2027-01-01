# AlmScape

[English](README.md) · [Čeština](README.cs.md) · **Deutsch** · [Español](README.es.md) · [Français](README.fr.md) · [Polski](README.pl.md)

Ein lebendiges Hintergrundbild für Windows: die Alpen, die Hohe Tatra und das Böhmische Mittelgebirge hinter den Desktopsymbolen, mit Tageszeit, Wetter und Jahreszeit des Augenblicks.

![AlmScape: Zugspitze, Matterhorn, Fuji, Oirase, Kelingking, Portland Head, Kinderdijk, Watzmann](docs/images/demo.webp)

[20-s-Video ansehen (MP4)](docs/images/almscape.mp4)

## Installation

1. Öffne [Releases](https://github.com/mareskav/AlmScape/releases/latest) und lade `AlmScape-Setup-<Version>-x64.exe` (die meisten PCs) oder `...-arm64.exe` (Snapdragon) herunter.
2. Starte die Datei. Sie installiert nur für dein Konto und braucht weder Administratorrechte noch .NET.
3. AlmScape erscheint im Infobereich der Taskleiste, und beim ersten Start fragt ein kurzer Assistent, was dir gefällt, wo du bist und ob die Wetterkarte angezeigt werden soll. Du kannst ihn im Reiter **Programm** der Einstellungen erneut starten. Die Karte lässt sich dort auch mit der Maus verschieben.

Die Dateien sind nicht signiert, deshalb kann Windows SmartScreen beim ersten Start warnen (**Weitere Informationen → Trotzdem ausführen**).
Das Signieren wird noch eingerichtet; die bisher veröffentlichten Dateien sind nicht signiert: [Code signing policy](README.md#code-signing-policy).

Nötig sind Windows 11 (mit WebView2), x64 oder ARM64. Eine Version für Linux oder macOS gibt es nicht.

## Anleitungen

Alles findest du im Fenster **Einstellungen…** im Menü des Symbols. Änderungen gelten sofort. Der Eibsee gehört zum Programm, die anderen Hintergründe werden von GitHub geladen (1 bis 2,5 MB), sobald du sie auswählst.

### Hintergrund wählen

Wähle auf der Seite **Hintergrund** ein Land und dann ein Bild. Bei mehreren Monitoren wählst du zuerst den Monitor; jeder kann einen eigenen Hintergrund haben. Dasselbe geht im Menü des Symbols: **Hintergrund → Land → Ort**. Markierst du Hintergründe im Fenster mit einem Stern, zeigt das Menü nur diese und den aktuellen. Mit **Hintergrund wechseln** geht es dort stündlich oder täglich zum nächsten.

### Standort festlegen

Nach dem Standort richten sich Sonne, Mond, Sterne und Wetter. Auf der Seite **Standort** suchst du einen Ort, klickst auf **Meinen Standort verwenden** oder gibst Koordinaten ein. Für ein Notebook auf Reisen aktiviere **Dem Standort dieses Computers weiter folgen**.

### Tageszeit, Jahreszeit und Wetter

Auf der Seite **Zeit und Wetter** lässt du alles automatisch oder wählst selbst. Dort stellst du auch die **Wetterquelle** ein.

- **Sonne und Mond auf jedem Hintergrund** zeigt beide auch dort, wo man sie am echten Himmel nicht sähe.
- **Seen nach der Temperatur vor Ort zufrieren lassen**: ausgeschaltet zählt die Temperatur bei dir, eingeschaltet die am See im Bild. Ohne Live-Wetter oder bei gewählter Jahreszeit entscheidet die Jahreszeit.
- **Nebel und Wolken nach dem Wetter am Ort des Hintergrunds** nimmt Nebel und Wolken vom Ort im Bild statt von deinem.

### Vorhersagekarte

Auf der Seite **Vorhersagekarte** wählst du die Bildschirmecke, Stunden oder Tage im Voraus, Größe und Transparenz.

**TMEP-Sensoren** (tmep.cz): aktiviere die Anzeige und füge die Adresse des JSON-Exports ein (für Druck und CO₂ mit `&extended=1` am Ende). Die Adressen bleiben auf deinem Computer.

### Leistung und Akku

Auf der Seite **Qualität und Effekte** senkst du die Qualität, schaltest Effekte ab oder wählst niedrige Qualität im Akkubetrieb. Das Bild hält an, wenn Fenster den Desktop verdecken, der Rechner gesperrt oder der Bildschirm aus ist. Der Effekt **Dunst** schaltet auch die ziehenden Wolkenfetzen ab.

### Autostart, Aktualisieren, Entfernen

Auf der Seite **Programm** stellst du den Start mit Windows, die Suche nach Updates und die Sprache ein. Eine installierte Kopie aktualisiert sich selbst (abschaltbar auf der Seite **Programm**); bei der portablen AlmScape beenden und die Exe ersetzen. Entfernen über **Installierte Apps** in den Windows-Einstellungen; Einstellungen und Protokoll bleiben in `%LOCALAPPDATA%\AlmScape`.

### Wenn etwas nicht geht

- **Kein Hintergrund zu sehen:** sieh ins Protokoll (**Programm → Protokoll**) und prüfe, ob die WebView2-Runtime installiert ist.
- **Wetter ohne Daten:** prüfe die Verbindung und die Wetterquelle; die App versucht es bald erneut.
- **Nach einem Windows-Update verschwunden:** AlmScape nutzt undokumentiertes Verhalten des Explorers, probiere eine neuere Version.

## Datenschutz und Lizenz

Für das Wetter wird nur der auf 0,1° (etwa 10 km) gerundete Standort gesendet. Die Ortssuche sendet den eingegebenen Namen, die App schlägt den Namen deines Standorts nach und fragt GitHub einmal täglich nach einer neuen Version. Ein zum ersten Mal gewählter Hintergrund wird von GitHub heruntergeladen. Kein Konto. Der Code steht unter der MIT-Lizenz.

<a id="reports"></a>

### Nutzungs- und Fehlerberichte

AlmScape fragt einmal, ob es Berichte senden darf. Ohne dein Ja wird dafür nichts erfasst oder gesendet, und auf der
Registerkarte **Programm** kannst du sie jederzeit wieder abschalten.

- Einmal am Tag, nach zehn Minuten Darstellung: Version von AlmScape, Prozessortyp, Windows-Build und Sprache;
  Grafikkarte, Anzahl der Monitore und Bildschirmklasse; Hintergrund, Qualität, Akkubetrieb, Bilder pro Sekunde (Ziel und erreicht),
  Prozessoranteil, Speicher und Zeit pro Bild; und ob es der erste Bericht des Tages, der Woche, des Monats oder
  überhaupt ist.
- Nach einem Fehler: Version, Prozessortyp und Windows-Build, Art und Code des Fehlers, ein kurzer Text ohne Pfade,
  Adressen und Namen sowie die Namen eigener Methoden von AlmScape.

Es gibt weder Namen noch Standort noch eine Kennung des Computers, deshalb lässt sich ein Bericht nicht wiederfinden,
anzeigen oder auf Wunsch löschen. **Letzten Bericht anzeigen** auf der Registerkarte **Programm** zeigt genau, was
gesendet wurde.

Die Daten dienen der Fehlerbehebung und zeigen, welche Versionen, Grafikkarten und Hintergründe Arbeit brauchen.
Verantwortlich ist der Autor von AlmScape: [almscape@mareska.xyz](mailto:almscape@mareska.xyz). Verarbeitet werden sie
von Cloudflare (ein Worker und eine Datenbank, der Code liegt in [server/reports](server/reports)), 90 Tage aufbewahrt
und danach nur als Monatssummen. Die Verkehrsstatistik von Cloudflare erfasst die Adresse, von der eine Anfrage kam,
und aus Datenbanksicherungen lassen sich gelöschte Zeilen noch einige Tage wiederherstellen.

## Für Fortgeschrittene und Entwickler

Ausführlich (auf Englisch):

- [Alle Optionen der Einstellungsdatei](README.md#settings-file)
- [Was genau wohin gesendet wird](README.md#requests)
- [Aus dem Quellcode bauen](docs/BUILDING.md)
- [Lizenzen der Daten und Modelle](THIRD-PARTY-NOTICES.md)
