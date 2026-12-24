#ifndef StageDir
  #error StageDir required
#endif
#ifndef BrandDir
  #error BrandDir required
#endif
#ifndef OutputDir
  #error OutputDir required
#endif
[Setup]
AppId={{A5A093FC-8570-4D41-93CC-E23C8D641933}
AppName=KillerMaxCLI Exterm
AppVersion=0.1.0-beta.2
AppVerName=KillerMaxCLI Exterm 0.1.0 Public Beta
AppPublisher=gdacoff / KillerZero_11
AppPublisherURL=https://github.com/gdacoff/KillerMaxCLI
AppSupportURL=https://github.com/gdacoff/KillerMaxCLI/issues
AppUpdatesURL=https://github.com/gdacoff/KillerMaxCLI/releases
DefaultDirName={localappdata}\Programs\KillerMaxCLI
DefaultGroupName=KillerMaxCLI
UninstallDisplayIcon={app}\KillerMax.exe
UninstallDisplayName=KillerMaxCLI Exterm
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
DisableProgramGroupPage=yes
DisableWelcomePage=no
DisableReadyPage=no
WizardStyle=modern dark
WizardSizePercent=122,115
WizardImageFile={#BrandDir}\wizard.png
WizardSmallImageFile={#BrandDir}\small.png
WizardImageBackColor=$12081B
WizardSmallImageBackColor=$12081B
SetupIconFile={#BrandDir}\max.ico
Compression=lzma2/ultra64
SolidCompression=yes
OutputDir={#OutputDir}
OutputBaseFilename=KillerMaxCLI-0.1.0-beta.2-win-x64-Setup
CloseApplications=yes
RestartApplications=no
UsePreviousAppDir=yes
VersionInfoCompany=gdacoff
VersionInfoDescription=KillerMaxCLI Exterm Windows Setup
VersionInfoVersion=0.1.0.2
VersionInfoProductName=KillerMaxCLI Exterm
VersionInfoProductVersion=0.1.0.2
[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"
Name: "russian"; MessagesFile: "compiler:Languages\Russian.isl"
[Tasks]
Name: "desktopicon"; Description: "{cm:DesktopShortcuts}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked
[CustomMessages]
english.DesktopShortcuts=Create Desktop shortcuts for MAX Desktop and Terminal
russian.DesktopShortcuts=Создать ярлыки MAX Desktop и Terminal на рабочем столе
english.LaunchMax=Open MAX Desktop and choose a project
russian.LaunchMax=Открыть MAX Desktop и выбрать папку проекта
english.WelcomeLabel2=Install MAX Desktop and Terminal together. The Node.js runtime is included; existing provider accounts are left untouched.%n%nChoose a folder for the application on the next page. You can choose a separate coding project when MAX opens.
russian.WelcomeLabel2=Установите MAX Desktop и Terminal вместе. Node.js уже включён в установщик. Ваши аккаунты CLI останутся без изменений.%n%nНа следующем шаге выберите папку приложения. Рабочую папку проекта можно выбрать при запуске MAX.
[Files]
Source: "{#StageDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Icons]
Name: "{group}\MAX Desktop"; Filename: "{app}\KillerMax.exe"; WorkingDir: "{userdocs}"
Name: "{group}\MAX Terminal"; Filename: "{app}\kil.exe"; Parameters: "--choose-folder"; WorkingDir: "{userdocs}"
Name: "{group}\Uninstall MAX"; Filename: "{uninstallexe}"
Name: "{autodesktop}\MAX Desktop"; Filename: "{app}\KillerMax.exe"; WorkingDir: "{userdocs}"; Tasks: desktopicon
Name: "{autodesktop}\MAX Terminal"; Filename: "{app}\kil.exe"; Parameters: "--choose-folder"; WorkingDir: "{userdocs}"; Tasks: desktopicon
[Run]
Filename: "{app}\KillerMax.exe"; Description: "{cm:LaunchMax}"; Flags: postinstall nowait skipifsilent unchecked
[Code]
procedure InitializeWizard;
begin
  WizardForm.WelcomeLabel2.Caption := ExpandConstant('{cm:WelcomeLabel2}');
end;
