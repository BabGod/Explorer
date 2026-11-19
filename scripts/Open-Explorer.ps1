#requires -Version 7.0
[CmdletBinding()]
param([switch]$NoErrorDialog)
$ErrorActionPreference = 'Stop'
$appRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$appUrl = 'http://127.0.0.1:48765'
$startScript = Join-Path $appRoot 'Start-Explorer.ps1'
$workPath = Join-Path $appRoot 'work'

function Resolve-ExplorerPowerShell {
    $command = Get-Command pwsh.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    $candidates = @($(if ($command) { $command.Source }), (Join-Path $PSHOME 'pwsh.exe'))
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf)) { return [IO.Path]::GetFullPath($candidate) }
    }
    throw 'PowerShell 7 could not be found. Open Explorer from a working PowerShell 7 installation.'
}
function Resolve-ExplorerChrome {
    $candidates = @()
    if ($env:ProgramFiles) { $candidates += Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe' }
    $programFilesX86 = [Environment]::GetEnvironmentVariable('ProgramFiles(x86)')
    if ($programFilesX86) { $candidates += Join-Path $programFilesX86 'Google\Chrome\Application\chrome.exe' }
    if ($env:LOCALAPPDATA) { $candidates += Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe' }
    $command = Get-Command chrome.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($command) { $candidates += $command.Source }
    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate -PathType Leaf) { return [IO.Path]::GetFullPath($candidate) }
    }
    throw 'Google Chrome is not installed in a supported location. Install Chrome or use Start-Explorer.ps1 to open the default browser.'
}
try {
    if ($appRoot.IndexOfAny([char[]]'[]') -ge 0) { throw 'This Windows launcher requires an application folder without square brackets. Move the checkout to a plain folder name and run the installer again.' }
    if (-not $IsWindows) { throw 'This desktop launcher requires Windows. Use the documented local server command on another OS.' }
    if (-not (Test-Path -LiteralPath $startScript -PathType Leaf)) { throw "Explorer startup script is missing: $startScript" }
    # The URL and startup file are fixed by this checkout, never by shell arguments or browser profile data.
    $powerShellPath = Resolve-ExplorerPowerShell
    $chromePath = Resolve-ExplorerChrome
    if ($startScript.Contains('"') -or $startScript.Contains([char]13) -or $startScript.Contains([char]10)) { throw 'The application path contains unsupported command-line characters.' }
    New-Item -ItemType Directory -Force -Path $workPath | Out-Null
    $launchId = [Guid]::NewGuid().ToString('N')
    $stdout = Join-Path $workPath "desktop-start-$launchId.log"
    $stderr = Join-Path $workPath "desktop-start-$launchId.error.log"
    # Start-Process joins ArgumentList entries; explicitly quote only the -File path.
    $arguments = '-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -File "' + $startScript + '" -NoBrowser'
    $helper = Start-Process -FilePath $powerShellPath -ArgumentList $arguments -WorkingDirectory $appRoot -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
    if (-not $helper.WaitForExit(45000)) {
        throw "Explorer startup is still pending after 45 seconds. Chrome was not opened. Review $stderr; no service was forcibly stopped."
    }
    if ($helper.ExitCode -ne 0) { throw "Explorer startup failed (exit $($helper.ExitCode)). Chrome was not opened. Review $stderr." }
    try { $health = Invoke-RestMethod -Uri "$appUrl/api/health" -TimeoutSec 3 } catch {
        throw "Explorer startup exited, but its health endpoint did not respond. Chrome was not opened. Review $stderr."
    }
    $expectedData = [IO.Path]::GetFullPath((Join-Path $appRoot 'data'))
    $expectedExports = [IO.Path]::GetFullPath((Join-Path $appRoot 'exports'))
    if ($health.ok -ne $true -or $health.dataPath -ne $expectedData -or $health.exportPath -ne $expectedExports) {
        throw 'The service on port 48765 is not the expected Explorer workspace. Chrome was not opened; the other service was left alone.'
    }
    # Visible app window is the requested user interface; only the startup helper is hidden.
    Start-Process -FilePath $chromePath -ArgumentList "--app=$appUrl" -WorkingDirectory $appRoot -WindowStyle Normal | Out-Null
    Write-Output "Explorer app-window launch requested at $appUrl."
    exit 0
} catch {
    $message = $_.Exception.Message
    try {
        New-Item -ItemType Directory -Force -Path $workPath | Out-Null
        $errorLog = Join-Path $workPath 'desktop-launcher-error.log'
        [IO.File]::AppendAllText($errorLog, ([DateTimeOffset]::Now.ToString('o') + ' ' + $message + [Environment]::NewLine))
        $message += [Environment]::NewLine + "Details: $errorLog"
    } catch {}
    if (-not $NoErrorDialog) {
        $shell = $null
        try {
            $shell = New-Object -ComObject WScript.Shell
            $null = $shell.Popup($message, 0, 'Explorer could not open', 16)
        } catch {} finally {
            if ($shell -and [Runtime.InteropServices.Marshal]::IsComObject($shell)) { [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($shell) }
        }
    }
    Write-Error -Message $message -ErrorAction Continue
    exit 1
}
