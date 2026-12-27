# Builds the downloadable single-file exes into dist\.
param(
    [string]$Version,
    [string[]]$Runtime = @('win-x64', 'win-arm64')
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
}
