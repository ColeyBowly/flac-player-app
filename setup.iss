; The installer, also used for updates. Built by .github/workflows/release.yml, or by hand:
; ISCC /DVersion=1.0.0 setup.iss   (after build.ps1)
#ifndef Version
  #define Version "1.0.0"
#endif
[Setup]
AppId=Faceplate
AppName=Faceplate
AppVersion={#Version}
AppPublisher=ColeyBowly
AppPublisherURL=https://github.com/ColeyBowly/flac-player-app
VersionInfoVersion={#Version}
DefaultDirName={localappdata}\Programs\Faceplate
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.19041
OutputDir=publish
OutputBaseFilename=Faceplate-Setup
SetupIconFile=src\App\app.ico
UninstallDisplayIcon={app}\Faceplate.exe
UninstallDisplayName=Faceplate
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
CloseApplications=no
ChangesAssociations=yes

[Tasks]
Name: desktopicon; Description: "Put an icon on the desktop"

[InstallDelete]
; Pages carry a new name in every build, and old ones would pile up. The script belongs to an earlier way of installing.
Type: filesandordirs; Name: "{app}\ui"
Type: files; Name: "{app}\install.ps1"
Type: files; Name: "{app}\models\*.onnx"

Type: filesandordirs; Name: "{app}\notes"

[UninstallDelete]
; The networks that write the game's notes were fetched later, and are far too big to leave behind.
Type: filesandordirs; Name: "{localappdata}\Faceplate\notes"

[Files]
Source: "publish\Faceplate\*"; DestDir: "{app}"; Excludes: "*.pdb"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{autoprograms}\Faceplate"; Filename: "{app}\Faceplate.exe"; Comment: "Music player"
Name: "{autodesktop}\Faceplate"; Filename: "{app}\Faceplate.exe"; Comment: "Music player"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Uninstall\Faceplate"; Flags: deletekey
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\App Paths\Faceplate.exe"; ValueType: string; ValueData: "{app}\Faceplate.exe"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\Applications\Faceplate.exe"; ValueType: string; ValueName: "FriendlyAppName"; ValueData: "Faceplate"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\Applications\Faceplate.exe\DefaultIcon"; ValueType: string; ValueData: "{app}\Faceplate.exe,0"
Root: HKCU; Subkey: "Software\Classes\Applications\Faceplate.exe\shell\open\command"; ValueType: string; ValueData: """{app}\Faceplate.exe"" ""%1"""
Root: HKCU; Subkey: "Software\Classes\Applications\Faceplate.exe\SupportedTypes"; ValueType: string; ValueName: ".flac"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\Applications\Faceplate.exe\SupportedTypes"; ValueType: string; ValueName: ".mp3"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\Applications\Faceplate.exe\SupportedTypes"; ValueType: string; ValueName: ".wav"; ValueData: ""
Root: HKCU; Subkey: "Software\Classes\Applications\Faceplate.exe\SupportedTypes"; ValueType: string; ValueName: ".m4a"; ValueData: ""

[Run]
Filename: "{app}\Faceplate.exe"; Description: "Open Faceplate"; Flags: nowait postinstall skipifsilent
Filename: "{app}\Faceplate.exe"; Flags: nowait; Check: Reopen

[Code]
const Running = 'Local\Faceplate-Running';
function Reopen: Boolean;
begin
  Result := WizardSilent and (ExpandConstant('{param:REOPEN|0}') = '1');
end;
function InitializeSetup: Boolean;
var i: Integer;
begin
  Result := True;
  { An update is started by the app itself just before it closes. }
  if ExpandConstant('{param:WAITFORAPP|0}') = '1' then
    for i := 1 to 60 do if CheckForMutexes(Running) then Sleep(500) else break;
  while CheckForMutexes(Running) do
    if WizardSilent or (MsgBox('Faceplate is open. Close it, then choose Retry.', mbInformation, MB_RETRYCANCEL) <> IDRETRY) then begin Result := False; break; end;
end;
function InitializeUninstall: Boolean;
begin
  Result := True;
  while CheckForMutexes(Running) do
    if MsgBox('Faceplate is open. Close it, then choose Retry.', mbInformation, MB_RETRYCANCEL) <> IDRETRY then begin Result := False; break; end;
end;
