# KillerMaxCLI command uninstall. Only the files recorded by the command
# installer and its owned PATH entry are removed. Modified and unrelated files
# are preserved, including all project workspaces and provider credentials.
& {
  $ErrorActionPreference = 'Stop'
  $requested = if ($env:KILLERMAX_INSTALL_DIR) { $env:KILLERMAX_INSTALL_DIR } else { Join-Path $env:LOCALAPPDATA 'Programs\KillerMaxCLI-Terminal' }
  $target = [IO.Path]::GetFullPath($requested).TrimEnd('\')
  $receipt = Join-Path $target '.killermax-terminal-install.json'
  if (!(Test-Path -LiteralPath $receipt -PathType Leaf)) { throw "A command-installed KIL was not found at $target. No files were removed." }
  $root = Get-Item -LiteralPath $target -Force
  if ($root.FullName -ine $target -or ($root.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $target -eq [IO.Path]::GetPathRoot($target).TrimEnd('\')) { throw 'Unsafe installation directory.' }
  $saved = Get-Content -LiteralPath $receipt -Raw | ConvertFrom-Json
  if ($saved.product -ne 'KillerMaxCLI Terminal' -or $saved.installPath -ine $target -or !$saved.files) { throw 'Invalid install receipt; no files were removed.' }
  $managed = (Get-ItemProperty -LiteralPath 'HKCU:\Software\gdacoff\KillerMaxCLI-Terminal' -Name ManagedPath -ErrorAction SilentlyContinue).ManagedPath
  if ($managed -and $managed -ine $target) { throw 'Another KIL installation owns the PATH entry. Refusing to remove it.' }
  $helper = Join-Path $target 'path-helper.exe'
  $expected = ($saved.files | Where-Object path -eq 'path-helper.exe').sha256
  if (!(Test-Path -LiteralPath $helper -PathType Leaf) -or (Get-FileHash -LiteralPath $helper -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected) { throw 'PATH helper integrity check failed; no files were removed.' }
  & $helper remove $target
  if ($LASTEXITCODE -ne 0) { throw 'PATH cleanup failed; no application files were removed.' }
  $env:Path = (@($env:Path -split ';' | Where-Object { $_ -ine $target }) -join ';')
  $left = 0
  $dirs = New-Object 'System.Collections.Generic.HashSet[string]'
  foreach ($record in $saved.files) {
    $rel = [string]$record.path
    if ($rel -match '(^[/\\]|:|(^|[/\\])\.\.([/\\]|$))') { throw 'Invalid relative path in the install receipt.' }
    $full = [IO.Path]::GetFullPath((Join-Path $target ($rel.Replace('/','\'))))
    if (!$full.StartsWith($target+'\',[StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe path in the install receipt.' }
    if (!(Test-Path -LiteralPath $full -PathType Leaf)) { continue }
    # Do not traverse reparse-point parents, even if a directory was changed
    # after installing.
    $ancestor = Split-Path -Parent $full
    $linked = $false
    while ($ancestor -ine $target) {
      $null = $dirs.Add($ancestor)
      $a = Get-Item -LiteralPath $ancestor -Force
      if (($a.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { $linked = $true; break }
      $ancestor = Split-Path -Parent $ancestor
    }
    $f = Get-Item -LiteralPath $full -Force
    if ($linked -or ($f.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or (Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash.ToLowerInvariant() -ne $record.sha256) {
      $left++
      continue
    }
    Remove-Item -LiteralPath $full -Force
  }
  Remove-Item -LiteralPath $receipt -Force
  # Clean only recorded parent directories and never traverse linked parents.
  foreach ($dir in ($dirs | Sort-Object Length -Descending)) {
    if (!(Test-Path -LiteralPath $dir -PathType Container)) { continue }
    $linked = $false
    $ancestor = $dir
    while ($ancestor -ine $target) {
      if (!$ancestor.StartsWith($target+'\',[StringComparison]::OrdinalIgnoreCase)) { $linked=$true;break }
      $a = Get-Item -LiteralPath $ancestor -Force
      if (($a.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { $linked=$true;break }
      $ancestor=Split-Path -Parent $ancestor
    }
    if (!$linked -and @(Get-ChildItem -LiteralPath $dir -Force).Count -eq 0) { Remove-Item -LiteralPath $dir }
  }
  if (@(Get-ChildItem -LiteralPath $target -Force).Count -eq 0) { Remove-Item -LiteralPath $target }
  if ($left -gt 0) { Write-Warning "$left modified application file(s) were kept." }
  Write-Host 'KIL command installation removed. Projects, credentials and unrelated files were not removed.'
}