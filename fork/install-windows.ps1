# Installs and updates the Orca fork (antoncuranz/orca) for the current Windows user.
# No administrator rights, no Node.js, no build tools. See FORK.md for details.
#
# Usage:
#   powershell -ExecutionPolicy Bypass -File install-windows.ps1                # install/update to the latest release
#   powershell -ExecutionPolicy Bypass -File install-windows.ps1 -Version 1.4.281-fork.4
#   powershell -ExecutionPolicy Bypass -File install-windows.ps1 -Rollback       # restore the previous version

#requires -Version 5.1

[CmdletBinding()]
param(
  # Fork release to install, e.g. "1.4.281-fork.4" or "v1.4.281-fork.4". Default: the latest release.
  [string]$Version,
  # Default: %LOCALAPPDATA%\Programs\Orca-Fork
  [string]$InstallDir,
  # Restore the installation that the last update replaced, then exit.
  [switch]$Rollback,
  # Also create a desktop shortcut in addition to the Start Menu one.
  [switch]$DesktopShortcut
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue' # Invoke-WebRequest's progress bar roughly halves PS 5.1 download speed

$RepoOwner = 'antoncuranz'
$RepoName = 'orca'
$AppName = 'Orca-Fork'
$ExeName = 'Orca'
$ZipAsset = 'orca-windows-x64.zip'
$ChecksumAsset = 'orca-windows-x64.zip.sha256'

if (-not $InstallDir) {
  $InstallDir = Join-Path $env:LOCALAPPDATA "Programs\$AppName"
}
$RollbackDir = "$InstallDir.rollback"

# GitHub requires TLS 1.2; Windows PowerShell 5.1 does not enable it by default.
if ($PSVersionTable.PSVersion.Major -le 5) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
}

function Write-Message([string]$Text) { Write-Host $Text -ForegroundColor Cyan }
function Write-Advice([string]$Text) { Write-Host $Text -ForegroundColor Yellow }

function Fail([string]$Message) {
  Write-Host "ERROR: $Message" -ForegroundColor Red
  Write-Host 'Nothing was changed. Fix the problem above and run this script again.' -ForegroundColor Red
  exit 1
}

# "1.4.281-fork.4" -> comparable parts; anything else (upstream, rc, local builds) is not a fork release.
function Get-ForkVersionParts([string]$Value) {
  if ($Value -match '^v?(\d+)\.(\d+)\.(\d+)-fork\.(\d+)$') {
    [pscustomobject]@{
      Major = [int]$Matches[1]
      Minor = [int]$Matches[2]
      Patch = [int]$Matches[3]
      Fork = [int]$Matches[4]
      Text = "$($Matches[1]).$($Matches[2]).$($Matches[3])-fork.$($Matches[4])"
    }
  } else {
    $null
  }
}

# The packaged CLI manifest carries the exact channel version (see stampPackagedCliVersion).
function Get-InstalledVersion([string]$Dir) {
  $manifest = Join-Path $Dir 'resources\app.asar.unpacked\out\package.json'
  if (-not (Test-Path -LiteralPath $manifest)) {
    return $null
  }
  try {
    return ((Get-Content -LiteralPath $manifest -Raw) | ConvertFrom-Json).version
  } catch {
    return $null
  }
}

function Invoke-GitHubApi([string]$Uri, [string]$NotFoundMessage) {
  try {
    return Invoke-RestMethod -Uri $Uri -Headers @{ 'User-Agent' = 'orca-fork-installer' } -ErrorAction Stop
  } catch {
    $detail = $_.Exception.Message
    if ($NotFoundMessage -and $detail -match '404') {
      Fail $NotFoundMessage
    }
    if ($detail -match '403|rate limit') {
      Fail "GitHub API refused the request (rate limit or blocked network): $detail`nWait a few minutes or run this script from a network with access to api.github.com."
    }
    Fail "Could not reach the GitHub API: $detail`nCheck your internet connection, proxy or firewall, then run this script again."
  }
}

# Any Orca process that might run from the install directory. Unresolvable paths count as running:
# being wrong here only costs one close-the-app prompt, the opposite costs a failed update.
function Get-OrcaProcessesUnder([string]$Dir) {
  Get-Process -Name $ExeName -ErrorAction SilentlyContinue |
    Where-Object { $null -eq $_.Path -or $_.Path.StartsWith($Dir, [System.StringComparison]::OrdinalIgnoreCase) }
}

function Confirm-OrcaClosed([string]$Dir) {
  $running = @(Get-OrcaProcessesUnder $Dir)
  if ($running.Count -eq 0) {
    return
  }
  Write-Advice "Orca is running from '$Dir'."
  try {
    Read-Host 'Close Orca (save your work first), then press Enter to continue'
  } catch {
    Fail "Orca is running and this session cannot ask you to close it (non-interactive). Close Orca manually and run this script again."
  }
  $stillRunning = @(Get-OrcaProcessesUnder $Dir)
  if ($stillRunning.Count -gt 0) {
    Fail 'Orca is still running. Close every Orca window (also check the tray), then run this script again.'
  }
}

# Preserves the current installation at $RollbackDir before staging replaces it; restores it if staging fails.
function Move-StagedIntoInstall([string]$Staging, [string]$Target, [string]$Previous) {
  $parent = Split-Path -Parent $Target
  if (-not (Test-Path -LiteralPath $parent)) {
    New-Item -ItemType Directory -Path $parent -Force | Out-Null
  }
  $hadPrevious = Test-Path -LiteralPath $Target
  if ($hadPrevious) {
    if (Test-Path -LiteralPath $Previous) {
      Remove-Item -LiteralPath $Previous -Recurse -Force
    }
    Move-Item -LiteralPath $Target -Destination $Previous
  }
  try {
    try {
      Move-Item -LiteralPath $Staging -Destination $Target
    } catch {
      # A redirected TEMP can put staging on another volume, where directory moves fail.
      Copy-Item -LiteralPath $Staging -Destination $Target -Recurse -Force
    }
  } catch {
    if ($hadPrevious) {
      if (Test-Path -LiteralPath $Target) {
        Remove-Item -LiteralPath $Target -Recurse -Force
      }
      Move-Item -LiteralPath $Previous -Destination $Target
    }
    throw
  }
}

function Invoke-RollbackSwap([string]$Target, [string]$Previous) {
  if (-not (Test-Path -LiteralPath $Previous)) {
    Fail "There is no previous installation to restore at '$Previous'."
  }
  $parent = Split-Path -Parent $Target
  if (-not (Test-Path -LiteralPath $parent)) {
    New-Item -ItemType Directory -Path $parent -Force | Out-Null
  }
  $discarded = "$Target.discarded-$(Get-Date -Format yyyyMMddHHmmss)"
  $hadCurrent = Test-Path -LiteralPath $Target
  if ($hadCurrent) {
    Move-Item -LiteralPath $Target -Destination $discarded
  }
  try {
    Move-Item -LiteralPath $Previous -Destination $Target
  } catch {
    if ($hadCurrent) {
      Move-Item -LiteralPath $discarded -Destination $Target
    }
    throw
  }
  # The version you just left becomes the new rollback, so another -Rollback switches back again.
  if ($hadCurrent) {
    try {
      Move-Item -LiteralPath $discarded -Destination $Previous
    } catch {
      Remove-Item -LiteralPath $discarded -Recurse -Force -ErrorAction SilentlyContinue
      Write-Advice "Could not keep the version you left as the new rollback: $($_.Exception.Message)"
    }
  }
}

function New-AppShortcut([string]$ShortcutPath, [string]$TargetExe, [string]$WorkingDir) {
  try {
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($ShortcutPath)
    $shortcut.TargetPath = $TargetExe
    $shortcut.WorkingDirectory = $WorkingDir
    $shortcut.IconLocation = "$TargetExe,0"
    $shortcut.Save()
  } catch {
    Write-Advice "Could not create the shortcut '$ShortcutPath' ($($_.Exception.Message)). Start Orca via '$TargetExe'."
  }
}

function Find-LatestRelease {
  $releases = Invoke-GitHubApi "https://api.github.com/repos/$RepoOwner/$RepoName/releases?per_page=100"
  $candidates = foreach ($release in $releases) {
    $parts = Get-ForkVersionParts ([string]$release.tag_name)
    if (-not $parts) {
      continue
    }
    $zip = $release.assets | Where-Object { $_.name -eq $ZipAsset }
    $checksum = $release.assets | Where-Object { $_.name -eq $ChecksumAsset }
    if ($zip -and $checksum) {
      [pscustomobject]@{
        Parts = $parts
        ZipUrl = $zip.browser_download_url
        ChecksumUrl = $checksum.browser_download_url
      }
    }
  }
  $candidates |
    Sort-Object { $_.Parts.Major }, { $_.Parts.Minor }, { $_.Parts.Patch }, { $_.Parts.Fork } |
    Select-Object -Last 1
}

function Find-ReleaseByVersion([string]$Wanted) {
  $release = Invoke-GitHubApi "https://api.github.com/repos/$RepoOwner/$RepoName/releases/tags/v$Wanted" "Release v$Wanted was not found on https://github.com/$RepoOwner/$RepoName/releases. Check the exact version."
  $zip = $release.assets | Where-Object { $_.name -eq $ZipAsset }
  $checksum = $release.assets | Where-Object { $_.name -eq $ChecksumAsset }
  if (-not $zip -or -not $checksum) {
    Fail "Release v$Wanted exists but has no Windows build ($ZipAsset). See https://github.com/$RepoOwner/$RepoName/releases."
  }
  [pscustomobject]@{
    Parts = (Get-ForkVersionParts $Wanted)
    ZipUrl = $zip.browser_download_url
    ChecksumUrl = $checksum.browser_download_url
  }
}

function Test-VersionNewer([object]$Left, [object]$Right) {
  $Left.Major -gt $Right.Major -or
    ($Left.Major -eq $Right.Major -and ($Left.Minor -gt $Right.Minor -or
      ($Left.Minor -eq $Right.Minor -and ($Left.Patch -gt $Right.Patch -or
        ($Left.Patch -eq $Right.Patch -and $Left.Fork -gt $Right.Fork)))))
}

$work = Join-Path ([System.IO.Path]::GetTempPath()) "orca-fork-install-$(Get-Date -Format yyyyMMddHHmmss)-$(Get-Random)"
try {
  if ($Rollback) {
    if ($Version) {
      Fail '-Rollback and -Version cannot be combined; rollback restores whatever the last update replaced.'
    }
    Write-Message "Restoring the previous installation into '$InstallDir'..."
    Confirm-OrcaClosed $InstallDir
    Invoke-RollbackSwap $InstallDir $RollbackDir
    $restored = Get-InstalledVersion $InstallDir
    Write-Message "Restored $(if ($restored) { "version $restored" } else { 'the previous installation' }) at '$InstallDir'."
    exit 0
  }

  if ($Version) {
    $wanted = Get-ForkVersionParts $Version
    if (-not $wanted) {
      Fail "'$Version' is not a fork release version. Expected a form like 1.4.281-fork.4, or omit -Version for the latest release."
    }
    Write-Message "Resolving fork release $($wanted.Text)..."
    $target = Find-ReleaseByVersion $wanted.Text
  } else {
    Write-Message "Looking up the latest fork release of $RepoOwner/$RepoName..."
    $target = Find-LatestRelease
    if (-not $target) {
      Fail "No fork release with a Windows build was found. Check https://github.com/$RepoOwner/$RepoName/releases."
    }
  }

  $installed = Get-InstalledVersion $InstallDir
  if ($installed) {
    Write-Message "Currently installed: $installed at '$InstallDir'."
  } else {
    Write-Message "No existing installation found at '$InstallDir'."
  }
  if ($installed -eq $target.Parts.Text) {
    Write-Message "Version $($target.Parts.Text) is already installed. Nothing to do."
    exit 0
  }
  if ($installed -and (Get-ForkVersionParts $installed)) {
    $current = Get-ForkVersionParts $installed
    if (Test-VersionNewer $current $target.Parts) {
      if (-not $Version) {
        Write-Message "Installed version $installed is newer than the latest release $($target.Parts.Text). Nothing to do."
        Write-Advice 'To downgrade on purpose, run this script with -Version <older version>.'
        exit 0
      }
      Write-Advice "Downgrading from $installed to $($target.Parts.Text) as requested; -Rollback can undo this."
    }
  }

  New-Item -ItemType Directory -Path $work -Force | Out-Null
  $zipFile = Join-Path $work $ZipAsset
  $checksumFile = Join-Path $work $ChecksumAsset
  $staging = Join-Path $work 'staged'

  Write-Message "Downloading $ZipAsset for $($target.Parts.Text)..."
  Invoke-WebRequest -Uri $target.ZipUrl -OutFile $zipFile -UseBasicParsing -ErrorAction Stop
  Invoke-WebRequest -Uri $target.ChecksumUrl -OutFile $checksumFile -UseBasicParsing -ErrorAction Stop

  $checksumText = Get-Content -LiteralPath $checksumFile -Raw
  if (-not ($checksumText -match '([0-9a-fA-F]{64})')) {
    Fail "The release's $ChecksumAsset does not contain a SHA-256 checksum; the release is incomplete."
  }
  $expected = $Matches[1].ToLowerInvariant()
  $actual = (Get-FileHash -LiteralPath $zipFile -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($expected -ne $actual) {
    Fail "Checksum mismatch for $ZipAsset (expected $expected, got $actual). The download was corrupted or tampered with; run this script again."
  }
  Write-Message 'Checksum verified.'

  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [System.IO.Compression.ZipFile]::ExtractToDirectory($zipFile, $staging)
  if (-not (Test-Path -LiteralPath (Join-Path $staging "$ExeName.exe"))) {
    Fail "The downloaded archive did not contain $ExeName.exe at its root; it is not the expected orca-windows-x64.zip layout."
  }

  Confirm-OrcaClosed $InstallDir

  Write-Message "Installing $($target.Parts.Text) into '$InstallDir'..."
  Move-StagedIntoInstall $staging $InstallDir $RollbackDir

  $startMenu = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\$AppName.lnk"
  New-AppShortcut $startMenu (Join-Path $InstallDir "$ExeName.exe") $InstallDir
  if ($DesktopShortcut) {
    New-AppShortcut (Join-Path ([Environment]::GetFolderPath('Desktop')) "$AppName.lnk") (Join-Path $InstallDir "$ExeName.exe") $InstallDir
  }

  Write-Message ''
  Write-Message "Installed Orca fork $($target.Parts.Text) at '$InstallDir'."
  if (Test-Path -LiteralPath $RollbackDir) {
    Write-Message "The previous installation is preserved at '$RollbackDir'; run this script with -Rollback to restore it."
  }
  Write-Message "Start it from the Start Menu (\"Orca-Fork\") or by running:"
  Write-Message "  $InstallDir\$ExeName.exe"
  Write-Message 'To update later, run this script again; it always installs the latest fork release.'
  Write-Message 'Your settings and application data (%APPDATA%\Orca and %USERPROFILE%\.config\orca) were not modified.'
  exit 0
} catch {
  Fail "$($_.Exception.Message)"
} finally {
  if (Test-Path -LiteralPath $work) {
    Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue
  }
}
