# AlmScape

Original live wallpaper for Windows: alpine landscape that follows real time, sun, moon, weather and seasons.

**Status: phase 5.** Mountain views rendered from real terrain, lit by the Sun and Moon of the moment,
with the current season and weather, behind the desktop icons.

## What it does

- Views: the Zugspitze from the Eibsee, the Matterhorn from the Riffelsee, Mont Blanc from Lac Blanc,
  Eiger, Mönch and Jungfrau from the Männlichen and the Watzmann.
- Sun and Moon positions are computed locally for the configured location.
- Current weather for the configured location: clouds, fog, rain, snow, thunderstorm and wind, from
  [Open-Meteo](https://open-meteo.com/). The tray menu can force a kind of weather instead.
- Seasons follow the date (reversed south of the equator) or the tray menu: snow line, colours of the
  meadows and larches. Snow lying at the configured location covers the landscape.
- Quality levels, switches for the expensive or distracting effects, lower quality on battery, and a
  view of its own for each monitor.
- Rendering stops when other windows cover the desktop (95 % by default), when the session is locked
  or the display is off.
- Tray menu (left or right click): view, location, time of day, season, weather, quality, effects, pause,
  start with Windows, exit, and under **More** the settings file, log and licences. The titles show the
  current choice, and changes apply at once.

## Download and run

Get `AlmScape-<version>-x64.exe` (most PCs) or `-arm64.exe` (Snapdragon) from
[Releases](https://github.com/mareskav/AlmScape/releases) and run it. There is no installer and no
.NET to install; keep the file where you want it to stay and tick **Start with Windows** in the tray
menu. To update, exit AlmScape and run the newer file. To remove it, untick that item, delete the exe
and `%LOCALAPPDATA%\AlmScape`.

The exes are not code-signed, so Windows SmartScreen may warn on the first run.

## Requirements

- Windows 11 (the desktop attachment relies on undocumented Explorer behaviour and may break with updates)
- .NET 10 SDK to build, WebView2 Runtime to run
- ARM64 or x64

## Build and run

`./build.ps1` makes the downloadable exes in `dist\`. The version is `<Version>` in
`src/AlmScape/AlmScape.csproj`; pushing a tag `v<version>` publishes a release.

```powershell
dotnet run --project src/AlmScape -c Release
```

Tests of the astronomy, weather and season code (Node.js):

```powershell
node --test tests/astro.test.mjs tests/weather.test.mjs tests/seasons.test.mjs tests/daytime.test.mjs
```

## The mountain pictures

`scene/build.py` renders them with Blender (5.x) from the
[Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/) tiles of each view, saved as
`scene/data/N47_E010.tif` and so on; it lists the tiles it is missing. The results are committed, so
building the app needs neither Blender nor the data.

```powershell
& "C:\Program Files (x86)\Steam\steamapps\common\Blender\blender.exe" --background --factory-startup --python scene/build.py -- --preview eibsee
```

`--preview` writes a small lit picture to `scene/out/`; without it the real layers go to
`src/AlmScape/web/`. Without a view name all of them are rendered.

## Settings

`%LOCALAPPDATA%\AlmScape\settings.json` is created on first start. Most of it is also in the tray
menu. Changes made in the file apply within seconds of saving it, without a restart. Unknown names in it
fall back to the default and numbers out of range to the nearest limit. A file with a syntax error is not
used but copied to `settings.broken.json`; the next change in the menu writes a new one.

The location is easier to change in the tray menu under **Location…**: search a
place by name, take it from Windows with **Use my location** (estimated from Wi-Fi or the network on a
PC without GPS), or type coordinates.

| Key | Meaning | Default |
|---|---|---|
| `Latitude`, `Longitude` | location for Sun, Moon and weather | 47.5, 11.0 (Bavarian Alps) |
| `LookUpPlaceNames` | ask Nominatim for the name of coordinates, **More → Look up place names** in the tray menu | `true` |
| `View` | mountain view, also in the tray menu | `eibsee` |
| `Weather` | `live`, or `clear`, `cloudy`, `overcast`, `fog`, `rain`, `snow`, `storm`; also in the tray menu | `live` |
| `TimeOfDay` | `auto`, or `dawn`, `morning`, `noon`, `afternoon`, `sunset`, `night`, or a clock time such as `17:30` (full hours are in the tray menu) | `auto` |
| `Season` | `auto`, or `spring`, `summer`, `autumn`, `winter`; also in the tray menu | `auto` |
| `Quality` | `low` (15 fps, half resolution), `balanced` (24 fps, 0.75), `high` (30 fps, full) or `custom` | `balanced` |
| `LowerOnBattery` | use `low` while running on battery, **Low while on battery** in the tray menu | `true` |
| `Fps`, `RenderScale` | frame rate limit (1–60) and render resolution (0.25–1) with `custom` | 24, 0.75 |
| `Reflections`, `Precipitation`, `Mist`, `Lightning` | effects | `true` |
| `MonitorViews` | views by monitor device name where they differ from `View` | `{}` |
| `PauseWhenCovered` | covered fraction of the desktop that pauses rendering (0.05–1) | 0.95 |

A search in **Location…** sends the typed name to `geocoding-api.open-meteo.com` (place data from
[GeoNames](https://www.geonames.org/), CC BY 4.0). With `Weather` set to `live` the app asks `api.open-meteo.com` every 30 minutes for the weather, sending
the location rounded to 0.1° (about 10 km) and nothing else beyond what any web request carries. With
any other choice, and without a search, it makes no network requests of its own, with one exception: the tray
menu and tooltip name the location, and for coordinates that come without a name the app asks
`nominatim.openstreetmap.org` once, with coordinates rounded to about a kilometre
(data © OpenStreetMap contributors). **More → Look up place names** switches that off. The free Open-Meteo API is for
non-commercial use; weather data by [Open-Meteo.com](https://open-meteo.com/),
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## License

The code is MIT, see [LICENSE](LICENSE). The mountains are rendered from elevation data:
produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH
2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. See
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
