# Builds the downloadable single-file exes into dist\, with -Installer also their installers.
param(
    [string]$Version,
    [string[]]$Runtime = @('win-x64', 'win-arm64'),
    [switch]$Installer
)

$ErrorActionPreference = 'Stop'
$project = Join-Path $PSScriptRoot 'src\AlmScape'
if (-not $Version) { $Version = ([xml](Get-Content "$project\AlmScape.csproj")).Project.PropertyGroup.Version }
$dist = Join-Path $PSScriptRoot 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null

foreach ($rid in $Runtime) {
    $out = Join-Path $dist $rid
    dotnet publish $project -c Release -r $rid --self-contained -o $out "-p:Version=$Version" `
        -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true `
        -p:EnableCompressionInSingleFile=true -p:DebugType=none
    if ($LASTEXITCODE) { throw "publish failed for $rid" }
    Copy-Item "$out\AlmScape.exe" (Join-Path $dist "AlmScape-$Version-$($rid.Substring(4)).exe") -Force

    if ($Installer) {
        $iscc = (Get-Command iscc -ErrorAction SilentlyContinue).Source
        if (-not $iscc) {
            $iscc = "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe" |
                Where-Object { Test-Path $_ } | Select-Object -First 1
        }
        if (-not $iscc) { throw 'Inno Setup 6 (ISCC.exe) not found' }
        & $iscc /Qp "/DAppVersion=$Version" "/DArch=$($rid.Substring(4))" "/DSource=$out\AlmScape.exe" "/O$dist" `
            (Join-Path $PSScriptRoot 'installer\AlmScape.iss')
        if ($LASTEXITCODE) { throw "installer failed for $rid" }
    }
}
