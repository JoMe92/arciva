; Installer for Windows, for one user and without administrator rights:
;   ISCC /DVersion=1.2.3 packaging\arciva.iss
[Setup]
AppId={{6C0E3C36-0C55-4F0B-9C5D-6D2E2F6B7A41}
AppName=Arciva
AppVersion={#Version}
AppPublisher=Arciva
DefaultDirName={localappdata}\Programs\Arciva
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
; An update replaces files of the running program.
CloseApplications=yes
OutputDir=..
OutputBaseFilename=arciva-windows-x64-setup
UninstallDisplayIcon={app}\arciva.exe
Compression=lzma2
SolidCompression=yes

[InstallDelete]
; Files of an earlier version.
Type: filesandordirs; Name: "{app}\_internal"

[Files]
Source: "..\dist\arciva\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{userprograms}\Arciva"; Filename: "{app}\arciva.exe"

[Run]
Filename: "{app}\arciva.exe"; Description: "Start Arciva"; Flags: nowait postinstall skipifsilent
