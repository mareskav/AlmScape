# AlmScape

[English](README.md) · [Čeština](README.cs.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Français](README.fr.md) · **Polski**

Żywa tapeta dla Windows: Alpy, Tatry Wysokie i Średniogórze Czeskie za ikonami pulpitu, z porą dnia, pogodą i porą roku z danej chwili.

![AlmScape: Zugspitze, Matterhorn, Fuji, Oirase, Kelingking, Portland Head, Kinderdijk, Watzmann](docs/images/demo.webp)

[Obejrzyj 20-sekundowy film (MP4)](docs/images/almscape.mp4)

## Instalacja

1. Otwórz [Releases](https://github.com/mareskav/AlmScape/releases/latest) i pobierz `AlmScape-Setup-<wersja>-x64.exe` (większość komputerów) albo `...-arm64.exe` (Snapdragon).
2. Uruchom plik. Instaluje się tylko dla twojego konta, nie wymaga uprawnień administratora ani .NET.
3. AlmScape pojawi się w zasobniku systemowym, a przy pierwszym uruchomieniu krótki kreator zapyta, co ci się podoba, gdzie jesteś i czy pokazywać kartę z prognozą. Możesz go uruchomić ponownie na karcie **Program** w ustawieniach. Kartę można tam też przeciągnąć myszą.

Pliki nie są podpisane, więc Windows SmartScreen może ostrzec przy pierwszym uruchomieniu (**Więcej informacji → Uruchom mimo to**).
Podpisywanie jest dopiero załatwiane; dotąd wydane pliki nie są podpisane: [Code signing policy](README.md#code-signing-policy).

Potrzebny jest Windows 11 (z WebView2), x64 lub ARM64. Nie ma wersji dla Linuksa ani macOS.

## Poradniki

Wszystko znajdziesz w oknie **Ustawienia…** w menu ikony. Zmiany działają od razu. Tło Eibsee jest częścią programu, pozostałe są pobierane z GitHuba (od 1 do 2,5 MB), gdy je wybierzesz.

### Wybór tła

Na karcie **Tło** wybierz kraj, a potem obraz. Przy kilku monitorach najpierw wybierz monitor; każdy może mieć inne tło. To samo w menu ikony: **Tło → kraj → miejsce**. Gdy w oknie oznaczysz tła gwiazdką, menu pokaże tylko je i tło aktualnie wyświetlane. Opcja **Zmieniaj tło** przełącza je tam na następne co godzinę lub codziennie.

### Ustawienie położenia

Od położenia zależą Słońce, Księżyc, gwiazdy i pogoda. Na karcie **Położenie** wyszukaj miejscowość, użyj **Użyj mojego położenia** albo wpisz współrzędne. Na laptopie w podróży włącz **Stale śledź położenie tego komputera**.

### Pora dnia, pora roku i pogoda

Na karcie **Czas i pogoda** zostaw wszystko automatycznie albo wybierz samodzielnie. Tam też ustawisz **Źródło pogody**.

- **Słońce i Księżyc na każdym tle** pokazuje je także tam, gdzie na prawdziwym niebie nie byłoby ich widać.
- **Zamarzanie jezior według temperatury w ich okolicy**: wyłączone — liczy się temperatura u ciebie, włączone — przy jeziorze na obrazie. Bez pogody na żywo lub przy wybranej porze roku decyduje pora roku.
- **Mgła i chmury według pogody w miejscu tła** bierze mgłę i chmury z miejsca na obrazie zamiast z twojego.

### Karta z prognozą

Na karcie **Karta z prognozą** wybierz róg ekranu, godziny lub dni naprzód, rozmiar i przezroczystość.

**Czujniki TMEP** (tmep.cz): włącz odczyty i dodaj adres eksportu JSON (dla ciśnienia i CO₂ z `&extended=1` na końcu). Adresy zostają na twoim komputerze.

### Wydajność i bateria

Na karcie **Jakość i efekty** obniż jakość, wyłącz efekty albo wybierz niską jakość na baterii. Obraz zatrzymuje się, gdy okna zasłaniają pulpit, komputer jest zablokowany lub ekran wyłączony. Efekt **Mgiełka** wyłącza też przesuwające się strzępy chmur.

### Autostart, aktualizacja, odinstalowanie

Na karcie **Program** włączysz uruchamianie z systemem, sprawdzanie aktualizacji i wybierzesz język. Zainstalowana kopia aktualizuje się sama (wyłączysz to na karcie **Program**); w przenośnej zamknij AlmScape i podmień exe. Odinstalujesz w **Zainstalowane aplikacje** w Ustawieniach Windows; ustawienia i dziennik zostają w `%LOCALAPPDATA%\AlmScape`.

### Gdy coś nie działa

- **Nie widać tapety:** zajrzyj do dziennika (**Program → Dziennik**) i sprawdź, czy jest zainstalowany WebView2 Runtime.
- **Pogoda bez danych:** sprawdź połączenie i źródło; aplikacja spróbuje ponownie.
- **Zniknęła po aktualizacji Windows:** AlmScape korzysta z nieudokumentowanego zachowania Eksploratora; spróbuj nowszej wersji.

## Prywatność i licencja

Do pogody wysyłane jest tylko położenie zaokrąglone do 0,1° (około 10 km). Wyszukiwanie miejsca wysyła wpisaną nazwę, aplikacja sprawdza nazwę twojego położenia i raz dziennie pyta GitHub o nową wersję. Tło wybrane po raz pierwszy jest pobierane z GitHuba. Bez konta. Kod jest na licencji MIT.

<a id="reports"></a>

### Raporty o działaniu i błędach

AlmScape raz pyta, czy może wysyłać raporty. Bez twojej zgody nic się do nich nie zbiera ani nie wysyła, a na karcie
**Program** możesz je w każdej chwili wyłączyć.

- Raz dziennie, po dziesięciu minutach rysowania: wersja AlmScape, typ procesora, kompilacja Windows i język; karta
  graficzna, liczba monitorów i klasa ekranu; tło, jakość, praca na baterii, klatki na sekundę (docelowe i osiągane), udział procesora, pamięć
  i czas na klatkę; oraz czy to pierwszy raport dnia, tygodnia, miesiąca lub w ogóle.
- Po awarii: wersja, typ procesora i kompilacja Windows, rodzaj błędu i jego kod, krótki tekst bez ścieżek, adresów i
  nazw oraz nazwy własnych metod AlmScape.

Nie ma nazwiska, lokalizacji ani identyfikatora komputera, więc raportu nie da się później odnaleźć, pokazać ani
usunąć na żądanie. **Pokaż ostatni raport** na karcie **Program** pokazuje dokładnie to, co wysłano.

Dane służą do naprawiania błędów i sprawdzania, które wersje, karty graficzne i tła wymagają pracy. Odpowiada za nie
autor AlmScape: [almscape@mareska.xyz](mailto:almscape@mareska.xyz). Przetwarza je Cloudflare (Worker i baza danych,
kod jest w [server/reports](server/reports)), są przechowywane 90 dni, a potem tylko jako sumy miesięczne. Statystyki
ruchu Cloudflare zapisują adres, z którego przyszło żądanie, a z kopii bazy można przez kilka dni odtworzyć usunięte
wiersze.

## Dla zaawansowanych i programistów

Szczegółowo (po angielsku):

- [Wszystkie opcje pliku ustawień](README.md#settings-file)
- [Co i dokąd jest wysyłane](README.md#requests)
- [Budowanie ze źródeł](docs/BUILDING.md)
- [Licencje danych i modeli](THIRD-PARTY-NOTICES.md)
