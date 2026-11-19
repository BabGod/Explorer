#requires -Version 7.0
[CmdletBinding(SupportsShouldProcess)]
param([ValidateSet('Desktop','StartMenu','Both')][string]$Location = 'Both')
$ErrorActionPreference = 'Stop'
$appRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$openScript = Join-Path $PSScriptRoot 'Open-Explorer.ps1'
$startScript = Join-Path $appRoot 'Start-Explorer.ps1'
$iconPath = Join-Path $appRoot 'public\icons\explorer.ico'
$linkName = 'Explorer Field Guide.lnk'
$shell = $null

function Resolve-ExplorerPowerShell {
    $command = Get-Command pwsh.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    foreach ($candidate in @($(if ($command) { $command.Source }), (Join-Path $PSHOME 'pwsh.exe'))) {
        if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf)) { return [IO.Path]::GetFullPath($candidate) }
    }
    throw 'PowerShell 7 executable could not be found. Run this installer from a supported PowerShell 7 installation.'
}
function Read-ExplorerLinkFields($link) {
    return [pscustomobject]@{TargetPath=$link.TargetPath;Arguments=$link.Arguments;WorkingDirectory=$link.WorkingDirectory;IconLocation=$link.IconLocation;Description=$link.Description;WindowStyle=$link.WindowStyle}
}
try {
    if ($appRoot.IndexOfAny([char[]]'[]') -ge 0) { throw 'This Windows launcher requires an application folder without square brackets. Move the checkout to a plain folder name and run the installer again.' }
    if (-not $IsWindows) { throw 'Explorer shortcuts require Windows; this installer changes no other platform.' }
    foreach ($required in @($openScript, $startScript, $iconPath)) {
        if (-not (Test-Path -LiteralPath $required -PathType Leaf)) { throw "Required Explorer file is missing: $required" }
    }
    if ($openScript.Contains('"') -or $openScript.Contains([char]13) -or $openScript.Contains([char]10)) { throw 'The application path contains unsupported command-line characters.' }
    $powerShellPath = Resolve-ExplorerPowerShell
    $arguments = '-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -File "' + $openScript + '"'
    $description = "Explorer local dashboard launcher ($appRoot)"
    $iconLocation = "$iconPath,0"
    $shell = New-Object -ComObject WScript.Shell
    $destinations = @()
    if ($Location -in @('Desktop','Both')) { $destinations += [pscustomobject]@{Label='Desktop';Folder=[string]$shell.SpecialFolders.Item('Desktop')} }
    if ($Location -in @('StartMenu','Both')) { $destinations += [pscustomobject]@{Label='Start menu';Folder=[string]$shell.SpecialFolders.Item('Programs')} }
    # Preflight all destinations before saving any link; never replace an unrelated same-named link.
    $plans = @()
    foreach ($destination in $destinations) {
        if ([string]::IsNullOrWhiteSpace($destination.Folder) -or -not [IO.Path]::IsPathFullyQualified($destination.Folder)) { throw "Windows did not resolve the $($destination.Label) folder." }
        if (-not (Test-Path -LiteralPath $destination.Folder -PathType Container)) { throw "The $($destination.Label) folder is unavailable: $($destination.Folder)" }
        $linkPath = Join-Path $destination.Folder $linkName
        $link = $shell.CreateShortcut($linkPath)
        if (Test-Path -LiteralPath $linkPath) {
            $existing = Read-ExplorerLinkFields $link
            $owned = $existing.Arguments -eq $arguments -and $existing.WorkingDirectory -eq $appRoot -and $existing.Description -eq $description -and [IO.Path]::GetFileName($existing.TargetPath) -ieq 'pwsh.exe'
            if (-not $owned) { throw "An unrelated shortcut already exists at $linkPath. It was preserved; rename it yourself before retrying." }
        }
        $plans += [pscustomobject]@{Path=$linkPath;Link=$link}
    }
    $results = @()
    foreach ($plan in $plans) {
        if (-not $PSCmdlet.ShouldProcess($plan.Path, 'Create or refresh this Explorer launcher shortcut')) { continue }
        $plan.Link.TargetPath = $powerShellPath
        $plan.Link.Arguments = $arguments
        $plan.Link.WorkingDirectory = $appRoot
        $plan.Link.IconLocation = $iconLocation
        $plan.Link.Description = $description
        $plan.Link.WindowStyle = 7
        $plan.Link.Save()
        if (-not (Test-Path -LiteralPath $plan.Path -PathType Leaf)) { throw "Shortcut save did not produce a file: $($plan.Path)" }
        $verified = Read-ExplorerLinkFields ($shell.CreateShortcut($plan.Path))
        if ($verified.TargetPath -ne $powerShellPath -or $verified.Arguments -ne $arguments -or $verified.WorkingDirectory -ne $appRoot -or $verified.IconLocation -ne $iconLocation -or $verified.Description -ne $description -or $verified.WindowStyle -ne 7) {
            throw "Windows shortcut fields did not verify after save: $($plan.Path). Installation is incomplete."
        }
        $results += [pscustomobject]@{Path=$plan.Path;TargetPath=$verified.TargetPath;Arguments=$verified.Arguments;WorkingDirectory=$verified.WorkingDirectory;IconLocation=$verified.IconLocation;WindowStyle=$verified.WindowStyle}
    }
    if ($WhatIfPreference) { Write-Output 'Preview only. No shortcut was saved or pinned.' }
    else {
        $results | ConvertTo-Json -Depth 4
        Write-Output 'Explorer shortcuts verified. Taskbar pinning has not been performed. Pin the Explorer Field Guide shortcut separately in Windows and verify that pin starts this launcher.'
    }
    exit 0
} catch {
    Write-Error -Message $_.Exception.Message -ErrorAction Continue
    exit 1
} finally {
    if ($shell -and [Runtime.InteropServices.Marshal]::IsComObject($shell)) { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($shell) }
}
