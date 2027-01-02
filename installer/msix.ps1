# Builds the Microsoft Store package: dist\msix-<arch>\ and, where the Windows SDK is, dist\AlmScape-<version>-<arch>.msix.
# Name, Publisher and PublisherName come from Partner Center (Product identity). The defaults serve a local trial:
#   Add-AppxPackage -Register dist\msix-arm64\AppxManifest.xml      (needs Developer Mode)
param(
    [string]$Version,
    [string[]]$Runtime = @('win-x64', 'win-arm64'),
    [string]$Name = 'AlmScape.Dev',
    [string]$Publisher = 'CN=AlmScape.Dev',
    [string]$PublisherName = 'mareskav'
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot
$project = Join-Path $root 'src\AlmScape'
if (-not $Version) { $Version = ([xml](Get-Content "$project\AlmScape.csproj")).Project.PropertyGroup.Version }
$dist = Join-Path $root 'dist'
$makeappx = (Get-Command makeappx -ErrorAction SilentlyContinue).Source
if (-not $makeappx) {
    $makeappx = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\10.*\x64\makeappx.exe" -ErrorAction SilentlyContinue |
        Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1 -ExpandProperty FullName
}

foreach ($rid in $Runtime) {
    $arch = $rid.Substring(4)
    $out = Join-Path $dist "msix-$arch"
    if (Test-Path $out) { Remove-Item $out -Recurse -Force }
    # Not a single file: the package is a folder already, and nothing needs unpacking at every start.
    dotnet publish $project -c Release -r $rid --self-contained -o $out "-p:Version=$Version" -p:DebugType=none
    if ($LASTEXITCODE) { throw "publish failed for $rid" }

    New-Item -ItemType Directory -Force "$out\Assets" | Out-Null
    $icon = [System.Drawing.Icon]::new("$project\app.ico", 256, 256).ToBitmap()
    foreach ($logo in @{ StoreLogo = 50; Square44x44Logo = 44; Square150x150Logo = 150 }.GetEnumerator()) {
        $picture = [System.Drawing.Bitmap]::new($logo.Value, $logo.Value)
        $canvas = [System.Drawing.Graphics]::FromImage($picture)
        $canvas.InterpolationMode = 'HighQualityBicubic'
        $canvas.DrawImage($icon, 0, 0, $logo.Value, $logo.Value)
        $canvas.Dispose()
        $picture.Save("$out\Assets\$($logo.Key).png", [System.Drawing.Imaging.ImageFormat]::Png)
        $picture.Dispose()
    }

    $manifest = Get-Content "$PSScriptRoot\AppxManifest.xml" -Raw
    # The Store keeps the fourth part of the version for itself.
    $values = @{ Name = $Name; Publisher = $Publisher; PublisherName = $PublisherName; Version = "$Version.0"; Arch = $arch }
    foreach ($value in $values.GetEnumerator()) {
        $manifest = $manifest.Replace("{$($value.Key)}", [System.Security.SecurityElement]::Escape($value.Value))
    }
    Set-Content "$out\AppxManifest.xml" $manifest -Encoding utf8

    if ($makeappx) {
        & $makeappx pack /o /d $out /p (Join-Path $dist "AlmScape-$Version-$arch.msix") | Out-Null
        if ($LASTEXITCODE) { throw "makeappx failed for $rid" }
    } else {
        Write-Warning "makeappx.exe (Windows SDK) not found: only the folder $out was made."
    }
}
