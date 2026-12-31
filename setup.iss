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
SetupMutex=Local\Faceplate-Setup

[Tasks]
Name: desktopicon; Description: "Put an icon on the desktop"

; New files are first put beside the old ones, in "next", and take their place in one quick step at the end (Swap, below).
; Until then the old version is whole, so an update that is cut off, or that finds Faceplate open again, changes nothing.
[InstallDelete]
Type: filesandordirs; Name: "{app}\next"
; Belongs to an earlier way of installing.
Type: files; Name: "{app}\install.ps1"

[UninstallDelete]
; The networks that write the game's notes were fetched later, and are far too big to leave behind.
Type: filesandordirs; Name: "{localappdata}\Faceplate\notes"

[Files]
Source: "publish\Faceplate\*"; DestDir: "{app}\next"; Excludes: "*.pdb"; Flags: recursesubdirs ignoreversion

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

[Code]
const Running = 'Local\Faceplate-Running';
var Parts: TStringList; Failed: Boolean;
function CreateFile(Name: String; Access, Share: Cardinal; Security: Cardinal; How, Flags: Cardinal; Template: THandle): THandle; external 'CreateFileW@kernel32.dll stdcall';
function CloseHandle(h: THandle): Boolean; external 'CloseHandle@kernel32.dll stdcall';

{ Windows, a virus scanner or a page that is still closing can hold a file for a moment. }
function Move(const From, Target: String): Boolean;
var i: Integer;
begin
  for i := 1 to 40 do begin
    Result := RenameFile(From, Target);
    if Result then exit;
    Sleep(250);
  end;
  Log('Could not move ' + From);
end;
function Here(const Name: String): Boolean;
begin
  Result := FileExists(Name) or DirExists(Name);
end;
procedure ListParts;
var f: TFindRec;
begin
  Parts := TStringList.Create;
  Parts.Add('Faceplate.exe'); { last out and first back in }
  if FindFirst(ExpandConstant('{app}\next\*'), f) then
    try
      repeat if (f.Name <> '.') and (f.Name <> '..') and (CompareText(f.Name, Parts[0]) <> 0) then Parts.Add(f.Name); until not FindNext(f);
    finally
      FindClose(f);
    end;
end;
procedure PutBack(const App: String);
var i: Integer;
begin
  Log('Putting the old version back');
  for i := 0 to Parts.Count - 1 do
    if Here(App + 'old\' + Parts[i]) then begin
      if Here(App + Parts[i]) then Move(App + Parts[i], App + 'next\' + Parts[i]);
      Move(App + 'old\' + Parts[i], App + Parts[i]);
    end;
end;
procedure Remove(const Name: String);
begin
  DelTree(Name, DirExists(Name), True, True);
end;
function Swap: Boolean;
var App: String; i: Integer; Gate: THandle;
begin
  App := ExpandConstant('{app}\');
  Remove(App + 'old');
  Result := ForceDirectories(App + 'old');
  { Held open this way, the program can still be moved but no longer started, so nobody can open a half-changed copy. }
  Gate := CreateFile(App + Parts[0], $80000000, 4, 0, 3, 0, 0);
  { Somebody may have opened it just before that. }
  if FileExists(App + Parts[0]) then begin Sleep(1000); Result := Result and not CheckForMutexes(Running); end;
  for i := Parts.Count - 1 downto 0 do begin
    if Result and Here(App + Parts[i]) then Result := Move(App + Parts[i], App + 'old\' + Parts[i]);
    if Result then Result := Move(App + 'next\' + Parts[i], App + Parts[i]);
  end;
  if Result then Parts.SaveToFile(App + 'parts.txt') else PutBack(App);
  CloseHandle(Gate);
  if Result then Remove(App + 'old') else RemoveDir(App + 'old');
end;
function WaitUntilClosed: Boolean;
var i: Integer;
begin
  if WizardSilent then for i := 1 to 60 do if CheckForMutexes(Running) then Sleep(500) else break;
  Result := not CheckForMutexes(Running);
end;
procedure CurStepChanged(Step: TSetupStep);
var Code: Integer;
begin
  if Step <> ssPostInstall then exit;
  ListParts;
  repeat
    Failed := not (WaitUntilClosed and Swap);
  until not Failed or WizardSilent or (MsgBox('Faceplate is open. Close it, then choose Retry.', mbInformation, MB_RETRYCANCEL) <> IDRETRY);
  Remove(ExpandConstant('{app}\next'));
  if Failed then Log('Not updated. The old version stays, and tries again when it closes.');
  { Also after a failure: whoever asked for the update expects the app back. }
  if WizardSilent and (ExpandConstant('{param:REOPEN|0}') = '1') and not CheckForMutexes(Running) then
    Exec(ExpandConstant('{app}\Faceplate.exe'), '', '', SW_SHOWNORMAL, ewNoWait, Code);
end;
function GetCustomSetupExitCode: Integer;
begin
  if Failed then Result := 20 else Result := 0;
end;
function InitializeSetup: Boolean;
begin
  Result := True;
  { An update goes ahead, because it only waits for the app before the swap. }
  while Result and not WizardSilent and CheckForMutexes(Running) do
    Result := MsgBox('Faceplate is open. Close it, then choose Retry.', mbInformation, MB_RETRYCANCEL) = IDRETRY;
end;
function InitializeUninstall: Boolean;
begin
  Result := True;
  while CheckForMutexes(Running) do
    if MsgBox('Faceplate is open. Close it, then choose Retry.', mbInformation, MB_RETRYCANCEL) <> IDRETRY then begin Result := False; break; end;
end;
procedure CurUninstallStepChanged(Step: TUninstallStep);
var App, Name: String; i: Integer;
begin
  App := ExpandConstant('{app}\');
  if (Step <> usUninstall) or not FileExists(App + 'parts.txt') then exit;
  Parts := TStringList.Create; Parts.LoadFromFile(App + 'parts.txt');
  for i := 0 to Parts.Count - 1 do begin
    Name := Trim(Parts[i]);
    if (Name <> '') and (Pos('\', Name) = 0) and (Pos('..', Name) = 0) and (Pos('*', Name) = 0) then Remove(App + Name);
  end;
  Remove(App + 'old'); DeleteFile(App + 'parts.txt');
end;
