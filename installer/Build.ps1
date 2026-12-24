param(
 [Parameter(Mandatory=$true)][string]$BuildRoot,
 [Parameter(Mandatory=$true)][string]$NodeLicense,
 [Parameter(Mandatory=$true)][string]$InnoCompiler
)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$build=(Resolve-Path $BuildRoot).Path
$stage=Join-Path $build 'payload'
$brand=Join-Path $build 'brand'
$out=Join-Path $build 'release'
if(Test-Path -LiteralPath $stage){throw 'Use a fresh build directory (payload already exists).'}
foreach($d in @($stage,$brand,$out,(Join-Path $stage 'runtime'),(Join-Path $stage 'app'))){New-Item -ItemType Directory -Path $d -Force|Out-Null}
$app=Join-Path $stage 'app'
$node=(Get-Command node.exe).Source
if((& $node -p "process.arch") -ne 'x64'){throw 'Windows x64 Node is required'}
if((& $node -p "process.versions.node.split('.')[0]") -ne '24'){throw 'Node 24 required'}
if((Get-AuthenticodeSignature -FilePath $node).Status -ne 'Valid'){throw 'Node.js executable signature is not valid'}
Copy-Item -LiteralPath $node -Destination (Join-Path $stage 'runtime\node.exe')
Copy-Item -LiteralPath $NodeLicense -Destination (Join-Path $stage 'runtime\LICENSE.txt')
Copy-Item -LiteralPath (Join-Path $root 'package.json'),(Join-Path $root 'package-lock.json') -Destination $app
Copy-Item -LiteralPath (Join-Path $root 'THIRD_PARTY_NOTICES.md'),(Join-Path $root 'LICENSE') -Destination $app
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'notices') -Destination (Join-Path $app 'additional-notices') -Recurse
# Runtime files only: no legacy patcher, tests, logs, workspace,
# development backups, account state or personal directory contents.
foreach($f in Get-ChildItem -LiteralPath (Join-Path $root 'src') -Recurse -File -Filter '*.js'){
 $rel=$f.FullName.Substring($root.Length+1)
 if($rel -like 'src\patcher\*'){continue}
 $to=Join-Path $app $rel
 New-Item -ItemType Directory -Force -Path (Split-Path $to)|Out-Null
 Copy-Item -LiteralPath $f.FullName -Destination $to
}
New-Item -ItemType Directory -Path (Join-Path $app 'scripts'),(Join-Path $app 'desktop') -Force|Out-Null
foreach($name in @('desktop-cli.js','desktop.js','start-backend.mjs','desktop-launcher.js','desktop-host.js','desktop-runtime.js')){
 Copy-Item -LiteralPath (Join-Path $root "scripts\$name") -Destination (Join-Path $app "scripts\$name")
}
Copy-Item -LiteralPath (Join-Path $root 'desktop\dist') -Destination (Join-Path $app 'desktop\dist') -Recurse
Push-Location $app
try{
 & npm.cmd ci --omit=dev --ignore-scripts --no-fund --no-audit
 if($LASTEXITCODE -ne 0){throw 'Runtime dependency install failed'}
}finally{Pop-Location}
# The installed application is not an npm publication. Preserve the MIT license.
$pkg=Get-Content -LiteralPath (Join-Path $app 'package.json') -Raw|ConvertFrom-Json
$pkg.license='MIT'
$pkg|Add-Member -NotePropertyName private -NotePropertyValue $true -Force
[System.IO.File]::WriteAllText((Join-Path $app 'package.json'),($pkg|ConvertTo-Json -Depth 20),[System.Text.UTF8Encoding]::new($false))
Remove-Item -LiteralPath (Join-Path $app 'package-lock.json')
$csc=Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $csc /nologo /target:exe /r:System.Drawing.dll /out:"$build\Brand.exe" "$PSScriptRoot\Brand.cs"
if($LASTEXITCODE -ne 0){throw 'Brand artwork compilation failed'}
& "$build\Brand.exe" $brand
if($LASTEXITCODE -ne 0){throw 'Brand artwork creation failed'}
& $csc /nologo /target:winexe /platform:x64 /define:DESKTOP /r:System.Windows.Forms.dll /r:System.Core.dll /win32icon:"$brand\max.ico" /out:"$stage\KillerMax.exe" "$PSScriptRoot\Launcher.cs"
if($LASTEXITCODE -ne 0){throw 'Desktop launcher compilation failed'}
& $csc /nologo /target:exe /platform:x64 /r:System.Windows.Forms.dll /r:System.Core.dll /win32icon:"$brand\max.ico" /out:"$stage\kil.exe" "$PSScriptRoot\Launcher.cs"
if($LASTEXITCODE -ne 0){throw 'Terminal launcher compilation failed'}
@'
@echo off
"%~dp0runtime\node.exe" "%~dp0app\scripts\desktop-cli.js" %*
'@|Set-Content -LiteralPath (Join-Path $stage 'kil-desktop.cmd') -Encoding Ascii
@'
@echo off
"%~dp0kil.exe" %*
'@|Set-Content -LiteralPath (Join-Path $stage 'killermax.cmd') -Encoding Ascii
@'
KillerMaxCLI Exterm 0.1.0 Public Beta
Open MAX Desktop or MAX Terminal from the Start menu and choose a project folder.
Alternatively run kil.exe from a terminal in your project folder. Use kil.exe --help for commands.
The Node.js runtime is included. Install and sign in to your preferred CLI engines separately.
MAX is not a sandbox. Only open project folders you intend to let agents edit.
No model subscription or API credits are included. Usage may incur provider charges.
Node.js license: runtime\LICENSE.txt
Desktop third-party notices: app\THIRD_PARTY_NOTICES.md
Runtime dependency notices: app\node_modules (individual package licenses).
Additional upstream notices: app\additional-notices.
'@|Set-Content -LiteralPath (Join-Path $stage 'GETTING-STARTED.txt') -Encoding UTF8
& "$stage\kil.exe" --version
if($LASTEXITCODE -ne 0){throw 'Bundled terminal version check failed'}
& $InnoCompiler "/DStageDir=$stage" "/DBrandDir=$brand" "/DOutputDir=$out" "$PSScriptRoot\MAX.iss"
if($LASTEXITCODE -ne 0){throw 'Installer compilation failed'}
Get-ChildItem -LiteralPath $out -File|Select Name,Length
