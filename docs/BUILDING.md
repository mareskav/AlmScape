# Building AlmScape

Needs the .NET 10 SDK; the WebView2 Runtime to run.

`./build.ps1` makes the downloadable exes in `dist\`, with `-Installer` also the installers (needs
[Inno Setup 6](https://jrsoftware.org/isinfo.php)). The version is `<Version>` in
`src/AlmScape/AlmScape.csproj`; pushing a tag `v<version>` publishes a release.

```powershell
dotnet run --project src/AlmScape -c Release
```

Tests (Node.js, and one of the program itself):

```powershell
node --test (Get-Item tests/*.test.mjs)
dotnet run --project tests/rotation
```

The committed pictures below are enough to build the app. The commands that make them again use Blender
5.x as `blender`; put it on `PATH` or write the full path to `blender.exe`.

## The mountain pictures

`scene/build.py` renders them with Blender (5.x) from the
[Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/) tiles of each view, saved as
`scene/data/N47_E010.tif` and so on; it lists the tiles it is missing. The results are committed, so
building the app needs neither Blender nor the data.

The elevation data has a point every 30 m, so the script adds what is finer: gullies, ledges and cracks in the
rock and every single tree of the forests, all from rules. The summits, valleys and lakes are the real ones, the
detail on them is made up. A view takes from 4 to 10 minutes to render.

```powershell
blender --background --factory-startup --python scene/build.py -- --preview eibsee
```

`--preview` writes a small lit picture to `scene/out/`; without it the real layers go to
`src/AlmScape/web/`. Without a view name all of them are rendered.
`--chimneys` renders nothing: it only finds the chimneys of the view again and writes them to its `<view>.json`.

## The pictures of the views

The settings window shows each view as a small picture, `web/<view>-preview.webp`, drawn by the wallpaper page
itself in Microsoft Edge without a window. Run it after a change of the scenery; the results are committed.

```powershell
node scene/previews.mjs
```

Only the Eibsee is built into the program. The other views are downloaded when chosen, from the tag of the
running version, and checked against `src/AlmScape/downloads.json`. Write that list again after rendering a view
(a test fails otherwise):

```powershell
node scene/manifest.mjs
```

## The snow

`scene/snow.py` makes the grain of the snow close by, `snow.webp`, from two maps of
[Snow 02](https://polyhaven.com/a/snow_02) by Poly Haven (CC0). They are not in the repository; the script says
where it wants them. The result is committed, so only changing it needs them.

```powershell
blender --background --factory-startup --python scene/snow.py
```

## The trees

`scene/trees.py` makes the trees and rocks in the foreground from scans by
[Poly Haven](https://polyhaven.com) (CC0) and grows from rules what there is no scan of: broadleaf trees, the bare
larch, dwarf pines, shrubs and grass. The scans are not in the repository; `scene/cc0.py` lists them and says where
it wants them. The result is committed, so only changing it needs them.

The script renders four sheets of sprites with Blender, `trees-<sheet>-*.webp`: `green` and `winter` for the
valleys, `alpine-green` and `alpine-winter` for the views from high up, where only stone pines, larches and
low shrubs grow between the rocks. Leaves, grass and flowers are grey on the green sheets; the shader gives
them the colours of spring, summer or autumn. What stands where in which view and those colours are in
`src/AlmScape/web/trees.js`.

```powershell
blender --background --factory-startup --python scene/trees.py -- --preview green
```

`--preview` writes a smaller sheet and a lit picture of it to `scene/out/`. Without a sheet name all of them are
rendered.

## The stars

`src/AlmScape/web/stars.bin` holds the stars visible to the naked eye, packed by `scene/stars.py` from the
[HYG database](https://github.com/astronexus/HYG-Database). It is committed; to make it again, take
`hyg/CURRENT/hygdata_v40.csv.gz` from there and run:

```powershell
py scene/stars.py hygdata_v40.csv.gz
```


## Unfinished views

Oirase and the Plitvice Lakes are not offered yet. An empty file named `debug` in `%LOCALAPPDATA%\AlmScape` shows them
after a restart of the program.

## Microsoft Store package

`installer/msix.ps1` makes `dist/msix-<arch>/` and, where the Windows SDK's `makeappx.exe` is, an `.msix` from it. The
Store signs the package, so no certificate is needed. To try the folder without signing (Developer Mode on, the
installed program closed):

```powershell
./installer/msix.ps1 -Runtime win-arm64
Add-AppxPackage -Register dist/msix-arm64/AppxManifest.xml
```

For an upload, set the repository variables `STORE_NAME`, `STORE_PUBLISHER` and `STORE_PUBLISHER_NAME` to the values
under *Product identity* in Partner Center, run the **store** workflow and upload both packages from its artifact.

Run from the package, the program keeps its data in the package's own folder (taking the installed program's settings
over on the first start), starts with Windows through the package's startup task and leaves updates to the Store.
