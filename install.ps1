# KillerMaxCLI standalone Windows x64 command installer.
# Review this script before running it. It installs per-user, verifies the
# versioned runtime SHA-256, and never modifies provider credentials or projects.
& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  $tag = '0.1.0-beta.1'
  $sha = 'c99045525f81631740e0d44cf9d71f5f64b13e37687b06f3787d8a40b3d9fee7'
  $url = 'https://github.com/gdacoff/KillerMaxCLI/releases/download/v0.1.0-beta.1/killermax-cli-0.1.0-beta.1-win-x64.tar.gz'
  if ($env:OS -ne 'Windows_NT' -or ($env:PROCESSOR_ARCHITECTURE -ne 'AMD64' -and $env:PROCESSOR_ARCHITEW6432 -ne 'AMD64')) {
    throw 'This release supports Windows x64 only.'
  }
  $requested = if ($env:KILLERMAX_INSTALL_DIR) { $env:KILLERMAX_INSTALL_DIR } else { Join-Path $env:LOCALAPPDATA 'Programs\KillerMaxCLI-Terminal' }
  $target = [IO.Path]::GetFullPath($requested).TrimEnd('\')
  if ($target -eq [IO.Path]::GetPathRoot($target).TrimEnd('\') -or $target.Contains(';') -or $target.StartsWith('\\')) {
    throw 'Choose a local installation subdirectory without semicolons.'
  }
  $managed = (Get-ItemProperty -LiteralPath 'HKCU:\Software\gdacoff\KillerMaxCLI-Terminal' -Name ManagedPath -ErrorAction SilentlyContinue).ManagedPath
  if ($managed -and $managed -ine $target) { throw "A different managed KIL installation already owns the PATH entry: $managed. Uninstall it first." }
  $parent = Split-Path -Parent $target
  $receiptName = '.killermax-terminal-install.json'
  $receipt = Join-Path $target $receiptName
  $exe = Join-Path $target 'kil.exe'
  $helper = Join-Path $target 'path-helper.exe'
  function Confirm-FileHash($path, $expected) {
    if (!(Test-Path -LiteralPath $path -PathType Leaf)) { throw "Required file missing: $path" }
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected) { throw "Integrity check failed: $path" }
  }
  function Add-KilToPath {
    & $helper add $target
    if ($LASTEXITCODE -ne 0) { throw "KIL files are installed, but PATH could not be updated. Run: & '$exe' --help" }
    if (@($env:Path -split ';' | Where-Object { $_.TrimEnd('\') -ieq $target }).Count -eq 0) {
      if ($env:Path) { $env:Path += ';' + $target } else { $env:Path = $target }
    }
    $resolved = Get-Command kil -ErrorAction SilentlyContinue
    if (!$resolved -or $resolved.Source -ine $exe) {
      Write-Warning "Another kil command may take precedence. Run: & '$exe' --help"
      Write-Host 'Use Get-Command kil -All to inspect command resolution.'
    } else {
      Write-Host 'Ready. Run: kil --help'
    }
    Write-Host 'Open your project folder, run kil, then use /setup to configure the agents.'
  }
  if (Test-Path -LiteralPath $target) {
    $targetItem = Get-Item -LiteralPath $target -Force
    if (($targetItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'Refusing to overwrite a linked install directory.' }
    if (!(Test-Path -LiteralPath $receipt -PathType Leaf)) {
      throw "Installation directory already exists. Choose a new folder using KILLERMAX_INSTALL_DIR, or uninstall the previous installation first: $target"
    }
    $saved = Get-Content -LiteralPath $receipt -Raw | ConvertFrom-Json
    if ($saved.product -ne 'KillerMaxCLI Terminal' -or $saved.tag -ne $tag -or $saved.archiveSha256 -ne $sha -or $saved.installPath -ine $target) {
      throw 'A different installation exists. Uninstall it first or choose a separate installation folder.'
    }
    Confirm-FileHash $exe (($saved.files | Where-Object path -eq 'kil.exe').sha256)
    Confirm-FileHash $helper (($saved.files | Where-Object path -eq 'path-helper.exe').sha256)
    Confirm-FileHash (Join-Path $target 'runtime\node.exe') (($saved.files | Where-Object path -eq 'runtime/node.exe').sha256)
    Write-Host "KIL $tag is already installed in $target"
    Add-KilToPath
    return
  }
  New-Item -ItemType Directory -Force -Path $parent | Out-Null
  $workName = '.kil-install-' + [Guid]::NewGuid().ToString('N')
  $work = Join-Path $parent $workName
  $unpacked = Join-Path $work 'payload'
  New-Item -ItemType Directory -Path $unpacked -Force | Out-Null
  try {
    $archive = Join-Path $work 'runtime.tar.gz'
    Write-Host "Installing KIL $tag to $target"
    if ($env:KILLERMAX_LOCAL_ARCHIVE) {
      Copy-Item -LiteralPath $env:KILLERMAX_LOCAL_ARCHIVE -Destination $archive
    } else {
      Write-Host 'Downloading verified runtime from GitHub...'
      Invoke-WebRequest -Uri $url -UseBasicParsing -OutFile $archive
    }
    Confirm-FileHash $archive $sha
    $tar = Join-Path $env:SystemRoot 'System32\tar.exe'
    if (!(Test-Path -LiteralPath $tar -PathType Leaf)) { throw 'Windows tar.exe is required.' }
    $names = & $tar -tf $archive
    if ($LASTEXITCODE -ne 0) { throw 'Cannot list the runtime archive.' }
    foreach ($n in $names) {
      if ($n -match '(^[/\\]|:|(^|[/\\])\.\.([/\\]|$))') { throw 'Unexpected unsafe archive path.' }
    }
    & $tar -xf $archive -C $unpacked
    if ($LASTEXITCODE -ne 0) { throw 'Cannot extract the runtime archive.' }
    foreach ($required in @('kil.exe','path-helper.exe','runtime\node.exe','app\src\cli\index.js','app\package.json')) {
      if (!(Test-Path -LiteralPath (Join-Path $unpacked $required) -PathType Leaf)) { throw "Runtime missing $required" }
    }
    foreach ($forbidden in @('KillerMax.exe','kil-desktop.cmd','app\desktop')) {
      if (Test-Path -LiteralPath (Join-Path $unpacked $forbidden)) { throw "Unexpected Desktop component: $forbidden" }
    }
    $base = (Get-Item -LiteralPath $unpacked).FullName.TrimEnd('\')
    $files = @()
    foreach ($entry in Get-ChildItem -LiteralPath $base -Recurse -Force) {
      if (($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'Unexpected linked files in the runtime archive.' }
      if (!$entry.PSIsContainer) {
        $rel = $entry.FullName.Substring($base.Length+1).Replace('\','/')
        $files += [pscustomobject]@{path=$rel;sha256=(Get-FileHash -LiteralPath $entry.FullName -Algorithm SHA256).Hash.ToLowerInvariant()}
      }
    }
    $manifest = [ordered]@{product='KillerMaxCLI Terminal';tag=$tag;archiveSha256=$sha;installPath=$target;files=$files}
    [IO.File]::WriteAllText((Join-Path $base $receiptName),($manifest | ConvertTo-Json -Depth 5),[Text.UTF8Encoding]::new($false))
    if (Test-Path -LiteralPath $target) { throw 'The target appeared during setup. No existing directory was overwritten.' }
    if ([IO.Path]::GetFullPath($base) -ine [IO.Path]::GetFullPath($unpacked) -or (Split-Path -Parent $target) -ine $parent) { throw 'Install path safety check failed.' }
    Move-Item -LiteralPath $base -Destination $target
    Add-KilToPath
    & $exe --version
    if ($LASTEXITCODE -ne 0) { throw 'KIL failed its version check.' }
    Write-Host 'Installation complete. No Desktop application was installed.'
  } finally {
    # Delete only the newly created staging directory, never the install target.
    $safe = [IO.Path]::GetFullPath((Join-Path $parent $workName))
    if (Test-Path -LiteralPath $work) {
      $wi = Get-Item -LiteralPath $work -Force
      if ($wi.FullName -ieq $safe -and $wi.Name -eq $workName -and ($wi.Attributes -band [IO.FileAttributes]::ReparsePoint) -eq 0) {
        Remove-Item -LiteralPath $work -Recurse -Force
      }
    }
  }
}