; Per-user installer. Built by build.ps1 -Installer, which passes AppVersion, Arch and Source.

[Setup]
AppId={{6F0B7C7E-3B7A-4C55-9C1F-2E2F6B6C8A41}
AppName=AlmScape
AppVersion={#AppVersion}
AppVerName=AlmScape {#AppVersion}
; The signing service checks the product name and version written into setup itself.
VersionInfoVersion={#AppVersion}
AppPublisherURL=https://github.com/mareskav/AlmScape
PrivilegesRequired=lowest
DefaultDirName={autopf}\AlmScape
DisableProgramGroupPage=yes
DisableDirPage=auto
; The name of the program's own mutex: setup and uninstall wait for AlmScape to be exited.
AppMutex=Local\AlmScape
#if Arch == "arm64"
ArchitecturesAllowed=arm64
ArchitecturesInstallIn64BitMode=arm64
#else
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
#endif
OutputBaseFilename=AlmScape-Setup-{#AppVersion}-{#Arch}
SetupIconFile=..\src\AlmScape\app.ico
UninstallDisplayIcon={app}\AlmScape.exe
UninstallDisplayName=AlmScape
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
; The language of Windows, without asking.
ShowLanguageDialog=no

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "cs"; MessagesFile: "compiler:Languages\Czech.isl"
Name: "de"; MessagesFile: "compiler:Languages\German.isl"
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "fr"; MessagesFile: "compiler:Languages\French.isl"
Name: "pl"; MessagesFile: "compiler:Languages\Polish.isl"

[Files]
Source: "{#Source}"; DestDir: "{app}"; DestName: "AlmScape.exe"; Flags: ignoreversion
Source: "..\LICENSE"; DestDir: "{app}"
Source: "..\THIRD-PARTY-NOTICES.md"; DestDir: "{app}"

[Icons]
Name: "{autoprograms}\AlmScape"; Filename: "{app}\AlmScape.exe"

[Tasks]
Name: autostart; Description: "{cm:AutoStartProgram,AlmScape}"; Flags: unchecked

[Registry]
; The same value the tray menu's "Start with Windows" writes.
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "AlmScape"; ValueData: """{app}\AlmScape.exe"""; Tasks: autostart

[Run]
Filename: "{app}\AlmScape.exe"; Description: "{cm:LaunchProgram,AlmScape}"; Flags: nowait postinstall skipifsilent
; The program's own update runs setup silently and expects to be started again.
Filename: "{app}\AlmScape.exe"; Flags: nowait; Check: IsUpdate

[Code]
function IsUpdate: Boolean;
begin
  Result := ExpandConstant('{param:update|0}') = '1';
end;

var
  Installed: Boolean;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
    Installed := True;
end;

// The program has left to let an update in: if nothing was put in, it starts again as it was.
procedure DeinitializeSetup;
var
  Code: Integer;
begin
  if IsUpdate and not Installed then
    Exec(ExpandConstant('{param:old}'), '', '', SW_SHOW, ewNoWait, Code);
end;

// Removes "Start with Windows" if it starts this copy, whether setup or the tray menu wrote it.
procedure CurUninstallStepChanged(Step: TUninstallStep);
var
  Command: String;
begin
  if (Step = usPostUninstall)
    and RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'AlmScape', Command)
    and (Pos(Lowercase(ExpandConstant('{app}\')), Lowercase(Command)) > 0) then
    RegDeleteValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Run', 'AlmScape');
end;
