param(
 [Parameter(Mandatory=$true)][string]$FullPayload,
 [Parameter(Mandatory=$true)][string]$BuildRoot,
 [Parameter(Mandatory=$true)][ValidatePattern('^[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?$')][string]$Tag
)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$base=(Resolve-Path $FullPayload).Path
$build=(Resolve-Path $BuildRoot).Path
$stage=Join-Path $build 'payload'
$app=Join-Path $stage 'app'
$out=Join-Path $build 'release'
if(Test-Path -LiteralPath $stage){throw 'Use a fresh build directory.'}
foreach($d in @($app,$out)){New-Item -ItemType Directory -Force -Path $d|Out-Null}
Copy-Item -LiteralPath (Join-Path $base 'runtime') -Destination (Join-Path $stage 'runtime') -Recurse
Copy-Item -LiteralPath (Join-Path $base 'kil.exe'),(Join-Path $base 'killermax.cmd') -Destination $stage
foreach($n in @('src','node_modules','additional-notices')){Copy-Item -LiteralPath (Join-Path $base "app\$n") -Destination (Join-Path $app $n) -Recurse}
Copy-Item -LiteralPath (Join-Path $base 'app\package.json'),(Join-Path $base 'app\THIRD_PARTY_NOTICES.md'),(Join-Path $root 'LICENSE') -Destination $app
if(Test-Path -LiteralPath "$app\desktop"){throw 'Desktop files included unexpectedly'}
$j=Get-Content -LiteralPath "$app\package.json" -Raw|ConvertFrom-Json
$j.description='KillerMaxCLI Terminal standalone'
$j.license='MIT'
$j.bin=[pscustomobject]@{kil='src/cli/index.js';killermax='src/cli/index.js'}
$j.scripts=[pscustomobject]@{start='node src/cli/index.js';status='node src/cli/index.js --status';models='node src/cli/index.js --models'}
[IO.File]::WriteAllText("$app\package.json",($j|ConvertTo-Json -Depth 20),[Text.UTF8Encoding]::new($false))
$csc=Join-Path $env:SystemRoot 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $csc /nologo /target:exe /platform:x64 /r:System.Core.dll /out:"$stage\path-helper.exe" "$PSScriptRoot\PathHelper.cs"
if($LASTEXITCODE -ne 0){throw 'PATH helper compile failed'}
& "$stage\path-helper.exe" --selftest
if($LASTEXITCODE -ne 0){throw 'PATH self test failed'}
@'
KillerMaxCLI Terminal
Installed from PowerShell without a setup wizard. Desktop is not included. Node.js is bundled.
Run kil --help, cd to your project, then kil. Use /setup to choose your CLI engines and models. Install provider CLIs separately and sign in with their own tools. Run kil doctor for a no-model local test.
If another kil is installed and resolves first, use Get-Command kil -All in PowerShell or launch kil.exe from the selected install directory directly.
To uninstall, follow the command in the GitHub README.
Project MIT license: app\LICENSE. Node.js license: runtime\LICENSE.txt. Third-party notices: app\THIRD_PARTY_NOTICES.md, app\additional-notices, app\node_modules.
'@|Set-Content -LiteralPath "$stage\GETTING-STARTED.txt" -Encoding UTF8
& "$stage\kil.exe" --version
if($LASTEXITCODE -ne 0){throw 'CLI version failed'}
$name="killermax-cli-$Tag-win-x64.tar.gz"
$archive=Join-Path $out $name
& "$env:SystemRoot\System32\tar.exe" -czf $archive -C $stage .
if($LASTEXITCODE -ne 0){throw 'Archive creation failed'}
$hash=(Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
($hash+'  '+$name)|Set-Content -LiteralPath (Join-Path $out 'SHA256SUMS-CLI-RUNTIME.txt') -Encoding Ascii
$script=Get-Content -LiteralPath (Join-Path $root 'install.ps1') -Raw
$script=[regex]::Replace($script,'(?m)^  \$tag = ''[^'']+''\r?$',("  "+'$tag'+" = '$Tag'"))
$script=[regex]::Replace($script,'(?m)^  \$sha = ''[a-f0-9]{64}''\r?$',("  "+'$sha'+" = '$hash'"))
$url="https://github.com/gdacoff/KillerMaxCLI/releases/download/v$Tag/$name"
$script=[regex]::Replace($script,'(?m)^  \$url = ''[^'']+''\r?$',("  "+'$url'+" = '$url'"))
if(!$script.Contains($hash) -or !$script.Contains($url)){throw 'Installer template substitution failed'}
[IO.File]::WriteAllText((Join-Path $out 'install.ps1'),$script,[Text.UTF8Encoding]::new($false))
Copy-Item -LiteralPath (Join-Path $root 'uninstall.ps1') -Destination $out
Get-Item -LiteralPath $archive|Select Name,Length
Get-Content -LiteralPath (Join-Path $out 'SHA256SUMS-CLI-RUNTIME.txt')
