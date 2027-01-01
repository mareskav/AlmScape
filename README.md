# AlmScape

**English** · [Čeština](README.cs.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Français](README.fr.md) · [Polski](README.pl.md)

A live wallpaper for Windows: the Alps, the High Tatras and the Bohemian hills behind your desktop icons, with the time, weather and season of the moment.

![AlmScape: Zugspitze, Matterhorn, Fuji, Bled, Kelingking, Portland Head, Kinderdijk, Watzmann](docs/images/demo.webp)

[Watch the 20 s video (MP4)](docs/images/almscape.mp4)

| | |
|---|---|
| ![Evening at the Eibsee](docs/images/eibsee-sunset.jpg) Zugspitze, evening | ![The Matterhorn on a winter night](docs/images/matterhorn-night.jpg) Matterhorn, night |
| ![Mount Fuji in spring](docs/images/fuji-spring.jpg) Fuji, spring | ![The Watzmann in falling snow](docs/images/watzmann-snow.jpg) Watzmann, snow |
| ![Kelingking beach](docs/images/kelingking-summer.jpg) Kelingking, summer | ![Portland Head lighthouse at dusk](docs/images/portlandhead-evening.jpg) Portland Head, dusk |
| ![Windmills at Kinderdijk](docs/images/kinderdijk-wind.jpg) Kinderdijk, wind | |

## Install

1. Open [Releases](https://github.com/mareskav/AlmScape/releases/latest) and download
   `AlmScape-Setup-<version>-x64.exe` (most PCs) or `...-arm64.exe` (Snapdragon).
2. Run it. It installs for your user only and needs no administrator rights and no .NET.
3. AlmScape appears in the system tray, and on the first start a short setup guide asks what you like, where you
   are and whether to show the forecast card. Run it again from the **Program** tab in Settings.

The files are not code-signed, so Windows SmartScreen may warn on the first run (**More info → Run anyway**). See the
[Code signing policy](#code-signing-policy).

An installed copy updates itself; to update a portable one, exit AlmScape and replace the exe. To remove it, use **Installed apps** in Windows Settings;
settings and the log stay in `%LOCALAPPDATA%\AlmScape` until you delete that folder.

There is also a portable build, `AlmScape-<version>-<arch>.exe`: keep the file where you want it and tick
**Start with Windows** in the settings window.

**Requirements:** Windows 11, x64 or ARM64. There is no Linux or macOS version.

## What it does

- **Nineteen backgrounds** by country, the mountains made from real elevation data: the Zugspitze, the Matterhorn, Mont Blanc,
  Eiger, Mönch and Jungfrau, the Watzmann, the Oeschinensee, Hallstatt, Štrbské pleso in the High Tatras and
  the view from Milešovka, Spiš Castle, Lake Bled, Mount Fuji, the windmills of Kinderdijk,
  the lighthouse of Portland Head on the Atlantic, and the tropical beaches Anse Source d'Argent and Kelingking. Also the Westerheversand lighthouse on the Wadden Sea,
  the windmills of Consuegra, and the one at Vrátno.
  The Eibsee comes with the program; each of the others is downloaded from GitHub (1 to 2.5 MB) when you choose it.
- **Real sky:** Sun, Moon with its phase, stars and the Milky Way where they stand above you.
- **Live weather:** clouds, fog, rain, snow, thunderstorms and wind, torn clouds drifting through the valleys,
  lakes that freeze when it is cold enough.
- **Seasons** follow the date, and snow lying at your location covers the landscape.
- **Movement:** the birds of the place, from gulls and storks to alpine choughs, trees swaying in the wind,
  windmills turning with it, a sea that rises with it, the beam of a lighthouse at night, and now and then a herd of
  red deer, with calves.
- **Forecast card** (optional) with the next hours or days and your own [TMEP](https://tmep.cz) sensors.
- **Light on the PC:** it stops while windows cover the desktop.
- **English, Czech, German, French, Polish and Spanish**, following the language of Windows.

## How to

Everything is in **Settings…** in the menu of the tray icon. The forecast card can be dragged with the mouse on the
picture of the screen in its tab. Changes apply at once. The menu itself also
switches the background, time of day, weather and quality, and pauses the wallpaper.

- **Choose a background:** the **Background** tab, country first. With more monitors, pick the monitor first. Star the ones you like and the tray menu offers only those and the one shown. **Change background** there can move on to the next one every hour or every day.
- **Set your location:** the **Location** tab. Search a town, press **Use my location** or type coordinates.
  On a laptop that travels, turn on **Keep following this computer's location**.
- **Time, season, weather:** the **Time and weather** tab. Leave it on automatic or choose your own, and pick
  the weather source.
  - **Sun and Moon on every background** shows them even where the real sky would not.
  - **Lakes freeze by the temperature at their place** and **Fog and clouds by the weather at the background's
    place** take these from the place in the picture instead of yours.
- **Forecast card:** the **Forecast card** tab: screen corner, hours or days, size and transparency.
  For TMEP sensors turn on **Show readings from tmep.cz sensors** and paste the address of each JSON export
  (add `&extended=1` for pressure and CO₂).
- **Slow PC or battery:** the **Quality and effects** tab. The **Mist** effect also turns off the torn clouds.
- **Start with Windows, updates, language:** the **Program** tab.

## When something does not work

- **No wallpaper:** open the log (**Program** tab) and check that the WebView2 Runtime is installed.
- **Weather without data:** check the connection and the weather source; the app tries again.
- **Gone after a Windows update:** the wallpaper relies on undocumented Explorer behaviour; try a newer version.

## Privacy

For the weather, only your location rounded to 0.1° (about 10 km) is sent to the weather source. A place
search sends the typed name, and the app looks up the name of your location and checks GitHub for a new
version once a day. A background you choose for the first time is downloaded from GitHub. No account. Every request is described under [Advanced](#requests).

<a id="reports"></a>

### Usage and error reports

AlmScape asks once whether it may send reports. Nothing is collected for them or sent unless you say yes, and the
**Program** tab switches them off again at any time.

- Once a day, after ten minutes of drawing: the version of AlmScape, the processor type, the Windows build and the
  language; the graphics card, the number of monitors and the class of the screen; the background, the quality, whether
  on battery, the frames per second (aimed at and reached), the share of the processor, the memory and the time a frame takes; and whether
  this is the first report of this day, week, month or ever.
- After a failure: the version, the processor type and the Windows build, the kind of error and its code, a short text
  with paths, addresses and names taken out, and the names of AlmScape's own methods.

There is no name, location or identifier of the computer, so a report cannot be found again, shown to you or deleted on
request. **Show the last report** on the **Program** tab shows exactly what was sent.

The data is used to fix failures and to see which versions, graphics cards and backgrounds need work. The author of
AlmScape is responsible for it: [almscape@mareska.xyz](mailto:almscape@mareska.xyz). It is processed by Cloudflare
(a Worker and a database, the code is in [server/reports](server/reports)), kept for 90 days and then only as monthly
sums. Cloudflare's own traffic statistics record the address a request came from, and its database backups can
restore deleted rows for some days more.

## Advanced

For those who edit the settings file or the code.

### Details

- **Nineteen backgrounds**, chosen by country, the mountains built from real elevation data: the Zugspitze from the Eibsee, the Matterhorn from the
  Riffelsee, Mont Blanc from Lac Blanc, Eiger, Mönch and Jungfrau from the Männlichen, the Watzmann, the
  Blüemlisalp above the Oeschinensee, the Dachstein above the Hallstätter See and the High Tatras above Štrbské
  pleso with the Hotel Patria and the ski jumps, České středohoří from Milešovka with the castle of Házmburk, and
  Spiš Castle from the hills to its south, Lake Bled with its island from Mala Osojnica, Mount Fuji from the Chureito Pagoda, the
  windmills along a canal at Kinderdijk, whose sails turn as fast as the wind blows, and Portland Head Light in Maine above the open
  ocean, whose swell and surf follow the wind and whose beam sweeps over the water at night. Two beaches in the tropics, where it never
  snows: Anse Source d'Argent in the Seychelles with its granite boulders and shallow lagoon, and Kelingking on
  Nusa Penida from the top of the cliffs. Their palms sway and stream with the wind.
  Also the Westerheversand lighthouse in its salt marsh, the white windmills and the castle of Consuegra, the
  windmill of Vrátno with Bezděz behind it.
- **Real sky:** Sun, Moon with its phase, the visible stars and the Milky Way where they stand at your location.
  **Sun and Moon on every background** shows them everywhere instead: each crosses the picture from left to
  right, the Sun by day and the Moon by night.
- **Live weather** from [Open-Meteo](https://open-meteo.com/): clouds, fog, rain and snow as heavy as they
  fall, thunderstorms with flashes and forked bolts, wind and its gusts. You can also force a kind of weather.
- **Forecast card**, off by default: the weather now and either the next 3 to 5 hours or 3 to 5 days from today
  (a source with three-hour steps, such as OpenWeatherMap, shows those), in the corner of your choice on the main
  monitor. It can also show your own [TMEP](https://tmep.cz) sensors, added by the addresses of their JSON exports. A pressure in ppm is labelled as CO₂.
- **Weather source** of your choice: [Open-Meteo](https://open-meteo.com) (default),
  [MET Norway](https://api.met.no) ([CC BY 4.0](https://api.met.no/doc/License)),
  [OpenWeatherMap](https://openweathermap.org) with your own API key (weather data provided by OpenWeather), or your own
  source that answers like Open-Meteo. Only Open-Meteo and a source of your own report lying snow.
- **Lakes** freeze by the temperature where you are, or, with a switch on the **Time and weather** tab, by the
  temperature at the lake of the background. Without live weather, or in a season you chose, the season decides.
- **Torn clouds** drift along the slopes and through the valleys, more of them with cloud and rain and on fine
  mornings; the **Mist** effect turns them off. Another switch takes fog and clouds from the weather at the
  background's place instead of yours.
- **Seasons** follow the date (reversed south of the equator): snow line, meadows, larches. Snow lying at your
  location covers the landscape.
- **Movement:** birds typical of each view, by season, light and weather, owls at night, trees swaying with
  the wind, and now and then red deer, alone or in a herd with calves, grazing in front of the Eibsee, Watzmann,
  Hallstatt and Oeschinensee views, mostly around sunrise and sunset.
- **Light on the PC:** quality levels, switches for single effects, lower quality on battery, and no rendering
  while windows cover the desktop, the session is locked or the display is off.
- **A view of its own for each monitor.**

**Settings…** in the menu of the tray icon opens a window with everything, and pictures of the backgrounds. The menu
itself keeps what you may change on a whim: view, time of day, weather, quality and pause. Changes apply at once.

The app and the installer speak **English, Czech, German, French, Polish and Spanish**, following the language of Windows;
the **Program** tab of the settings window chooses one.

### Settings file

`%LOCALAPPDATA%\AlmScape\settings.json` is created on first start. Most of it is also in the settings
window. Changes made in the file apply within seconds of saving it, without a restart. Unknown names in it
fall back to the default and numbers out of range to the nearest limit. A file with a syntax error is not
used but copied to `settings.broken.json`; the next change in the program writes a new one.

The location is easier to change on the **Location** tab of the settings window: search a
place by name, take it from Windows with **Use my location** (estimated from Wi-Fi or the network on a
PC without GPS), or type coordinates.

**Keep following this computer's location** on the same tab is for a PC that travels: about every ten minutes
AlmScape asks Windows where it is and moves the location once it is more than 3 km away. Choosing a place by
hand switches it off.

| Key | Meaning | Default |
|---|---|---|
| `Latitude`, `Longitude` | location for Sun, Moon and weather | 47.5, 11.0 (Bavarian Alps) |
| `LookUpPlaceNames` | ask Nominatim for the name of coordinates | `true` |
| `FollowLocation` | move the location with the computer, a switch on the **Location** tab | `false` |
| `CheckForUpdates` | ask GitHub daily for a newer release | `true` |
| `AutoUpdate` | download and install it (installed copies only) | `true` |
| `UpdateTried` | written by the app: the version it last installed by itself | `null` |
| `Language` | `auto` (that of Windows), `en`, `cs`, `de`, `es`, `fr` or `pl` | `auto` |
| `View` | background, also in the tray menu | `eibsee` |
| `Weather` | `live`, or `clear`, `cloudy`, `overcast`, `fog`, `rain`, `snow`, `storm`; also in the tray menu | `live` |
| `ForecastCard` | `off`, or `top-left`, `top-right`, `bottom-left`, `bottom-right` | `off` |
| `Provider` | `open-meteo`, `met-norway`, `openweathermap` or `custom` | `open-meteo` |
| `OpenWeatherMapKey`, `CustomKey` | API keys, stored encrypted; enter them in the settings window | empty |
| `CustomAddress` | address of your own source; `{latitude}`, `{longitude}` and `{key}` are filled in | empty |
| `Tmep` | show the readings of the TMEP sensors, `null` for on if there are any | `null` |
| `TmepSensors` | addresses of JSON exports of TMEP sensors, shown on the forecast card | `[]` |
| `TimeOfDay` | `auto`, or `dawn`, `morning`, `noon`, `afternoon`, `sunset`, `night`, or a clock time such as `17:30` (full hours are also in the tray menu) | `auto` |
| `CardSize` | size of the forecast card and its text, `60` to `140` % | `85` |
| `CardTransparency` | how see-through the card's background is, `0` to `100` % | `15` |
| `ForecastView` | `hours-3` to `hours-5` or `days-3` to `days-5` | `hours-5` |
| `Season` | `auto`, or `spring`, `summer`, `autumn`, `winter` | `auto` |
| `Quality` | `low` (15 fps, half resolution), `balanced` (24 fps, 0.75), `high` (30 fps, full) or `custom` | `balanced` |
| `LowerOnBattery` | use `low` while running on battery | `true` |
| `Fps`, `RenderScale` | frame rate limit (1–60) and render resolution (0.25–1) with `custom` | 24, 0.75 |
| `Reflections`, `Precipitation`, `Mist`, `Lightning`, `Birds`, `Deer`, `MovingTrees` | effects | `true` |
| `SunAndMoonOnEveryView` | the Sun by day and the Moon by night on every background, wherever they really are | `false` |
| `IceAtTheView` | lakes freeze by the temperature at their place instead of yours | `false` |
| `Warnings` | notify about weather warnings of ČHMÚ (Czechia) or MeteoAlarm (elsewhere in Europe) | `false` |
| `WarningSource` | `auto`, or `openweathermap` (own key) | `auto` |
| `CloudsAtTheView` | fog and clouds by the weather at the background's place instead of yours | `false` |
| `MonitorViews` | backgrounds by monitor device name where they differ from `View` | `{}` |
| `Favourites` | starred backgrounds; when there are some, the tray menu offers only these | `[]` |
| `Rotation` | `off`, `hour` or `day`: how often the background moves on; also in the tray menu | `off` |
| `PauseWhenCovered` | covered fraction of the desktop that pauses rendering (0.05–1) | 0.95 |

### Requests

A search on the **Location** tab sends the typed name to `geocoding-api.open-meteo.com` (place data from
[GeoNames](https://www.geonames.org/), CC BY 4.0). With `Weather` set to `live` or the forecast card on, the app asks the chosen weather source every 30 minutes for the weather (`api.open-meteo.com` unless you choose another),
sending the location rounded to 0.1° (about 10 km) and nothing else beyond what any web request carries. With the card on, the app also asks each address entered for a TMEP sensor
every 2 minutes; the addresses, which may hold a key, are kept in the settings file and are not logged. With
any other choice, and without a search, it makes no network requests of its own, apart from reports you have agreed to and two exceptions: the
update check described below, and the tray
menu and tooltip name the location, and for coordinates that come without a name the app asks
`nominatim.openstreetmap.org` once, with coordinates rounded to about a kilometre
(data © OpenStreetMap contributors). **Look up place names** on the **Location** tab switches that off. With following switched on,
Windows is asked for the position (it may use Microsoft's location service), and each move brings a new weather
and name request; the position is then kept rounded to about a kilometre. The free Open-Meteo API is for
non-commercial use; weather data by [Open-Meteo.com](https://open-meteo.com/),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

With **Notify about weather warnings** switched on (off by default), a notification appears for each new warning
for the location, and the warnings in force are shown on the forecast card. In Czechia they are those of ČHMÚ: AlmScape asks `ags.cuzk.cz` once for the district of the
location, rounded to about a kilometre, and every 15 minutes `opendata.chmi.cz` for the warnings, which says nothing
about where you are. Data: [ČHMÚ](https://opendata.chmi.cz/) and © [ČÚZK](https://www.cuzk.cz/),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Elsewhere in Europe they come from [MeteoAlarm](https://meteoalarm.org/), and the location is not sent: every
8 minutes AlmScape fetches from `feeds.meteoalarm.org` the whole feed of the country, or of the few countries near
a border (up to a few megabytes), and works out on your computer which warnings are for you. For that it downloads
once from `gitlab.com` the outlines of MeteoAlarm's warning areas (31 MB, kept in `%LOCALAPPDATA%\AlmScape\meteoalarm`).
The notification names the national weather service that issued the warning and when. Information:
EUMETNET – MeteoAlarm,
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) with
[its terms](https://meteoalarm.org/en/live/page/terms-and-conditions). Warning kinds and levels are translated.

Time delays between this app and the [www.meteoalarm.org](https://www.meteoalarm.org) website are possible. For the
most up-to-date awareness information as published by the participating National Meteorological and Hydrological
Services, please refer to www.meteoalarm.org.

**Source of warnings** can be switched from `Automatic`, as above, to **OpenWeatherMap**, which also covers places
outside Europe. It needs your own key with the
[One Call API subscription](https://openweathermap.org/price): calls over the free daily limit are paid. Every 8
minutes AlmScape sends `api.openweathermap.org` the location, rounded to about a kilometre, and asks once for each
warning named there. The notification names the service that issued it, as OpenWeather passes it on.

With live weather and a switch for the weather at the background's place (the ice on lakes, or fog and clouds),
AlmScape also asks `api.open-meteo.com` every 30 minutes for the weather at the places of all the backgrounds,
which says nothing about you.

If you agreed to [usage and error reports](#reports), AlmScape posts them to the project's report server on
Cloudflare: the daily one after ten minutes of drawing, one after a failure shortly after the next start, and again in
an hour if the server does not answer. No cookies are kept and redirects are not followed. A build made without
`ReportsUrl`, such as your own, has no server to send to and asks nothing.

Once a day AlmScape asks `api.github.com` for the latest release, and tells you about a newer one in the tray
menu. A copy put there by the installer also downloads that
release's installer from GitHub, checks it against the SHA-256 GitHub reports for it, installs it and restarts; a
version is tried once. The exe is not signed, so this trusts the GitHub repository. Both have a switch on the
**Program** tab.

The pictures of a background other than the Eibsee are downloaded from `raw.githubusercontent.com`, from the tag of
the version you run, when you choose it; each file is checked against the SHA-256 built into the program.

### Development

How to build it, run the tests and render the pictures again: [docs/BUILDING.md](docs/BUILDING.md).

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by
[SignPath Foundation](https://signpath.org).

The signing is being arranged: **the files released so far are not signed.** Signed releases are built by
[GitHub Actions](.github/workflows/release.yml) from a version tag of this repository, and each signing request is
approved by hand.

- Committer, reviewer and approver: [mareskav](https://github.com/mareskav). Changes by anyone else are reviewed
  before they are merged.
- Privacy policy: [Privacy](#privacy) and [Requests](#requests). The services the app talks to have their own:
  [Open-Meteo](https://open-meteo.com/en/terms), [OpenStreetMap](https://osmfoundation.org/wiki/Privacy_Policy),
  [GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement),
  [Cloudflare](https://www.cloudflare.com/privacypolicy/) (reports) and
  [Microsoft](https://privacy.microsoft.com/privacystatement) (WebView2, Windows location); the optional warnings,
  sensors and weather sources you choose follow their providers' terms.

## License

The code is MIT, see [LICENSE](LICENSE). The mountains are rendered from elevation data:
produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH
2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.
The stars come from the HYG database by David Nash (astronexus),
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), the grain of the snow and the
models of trees and rocks from [Poly Haven](https://polyhaven.com), CC0. See
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
