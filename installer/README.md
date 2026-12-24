# Windows release builds

Build in a fresh directory on the selected drive. The Desktop version requires a verified Node.js 24 x64 executable and its matching official LICENSE, and an Inno Setup compiler. Use Inno Setup under its applicable licensing terms. Build Desktop first with `npm run build` from the repository root.

## Desktop installer

```powershell
.\installer\Build.ps1 -BuildRoot "D:\MAX-build" -NodeLicense "D:\NODE-LICENSE.txt" -InnoCompiler "D:\InnoSetup\ISCC.exe"
```

The build stages runtime source, production Desktop, npm production dependencies, notices, the project MIT license, and the signed Node.js executable. The output is under `release` in the selected build directory. No workspace data or provider credentials are included.

Desktop Setup registers a per-user uninstall entry, installs two Start Menu shortcuts, has an optional desktop shortcut task and does not change PATH or provider sign-in state. The user chooses a project folder when starting the application.

## Terminal-only command distribution

Build a standalone terminal runtime from the verified full installer payload and a new build directory:

```powershell
.\installer\Build-Terminal.ps1 -FullPayload "D:\MAX-build\payload" -BuildRoot "D:\MAX-terminal-build" -Tag "0.1.0-beta.3"
```

This produces a versioned runtime archive, its SHA-256 checksum, and matching PowerShell install/uninstall scripts. It does not create a CLI Setup.exe or bundle the Desktop assets. Upload the archive to the corresponding GitHub release before updating the public command script. Check actual anonymous downloads and test the command on an isolated per-user profile.

The standalone command installer verifies the pinned SHA-256, adds only its own directory to the user PATH, and uses an ownership receipt for removal. Existing provider accounts and projects are not changed.

## Signing and third-party notices

Setup is unsigned unless signed with an independently verified publisher certificate. The embedded Node runtime retains its vendor signature. Do not claim code signing if the application is unsigned. Keep the project MIT license and all third-party notices with the build.
