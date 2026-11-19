param([ValidateRange(1,300)][int]$TimeoutSeconds = 130)
$ErrorActionPreference = 'Stop'
$previewUrl = 'http://127.0.0.1:48765'
$expectedData = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'data'))
$expectedExports = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'exports'))
$writerLock = Join-Path $expectedData '.writer.lock'
try { $health = Invoke-RestMethod -Uri "$previewUrl/api/health" -TimeoutSec 2 } catch {
  if (Test-Path -LiteralPath $writerLock) { throw 'Explorer is not responding, but its workspace writer lock remains. Shutdown is not verified; no process was forced to stop.' }
  Write-Output 'Explorer is not running on its expected port and no workspace writer lock remains.'; exit 0
}
if ($health.dataPath -ne $expectedData -or $health.exportPath -ne $expectedExports) { throw 'The service on this port is not this Explorer workspace. Nothing was stopped.' }
$initialLock = if (Test-Path -LiteralPath $writerLock) { Get-Content -LiteralPath $writerLock -Raw | ConvertFrom-Json } else { $null }
Invoke-RestMethod -Method Post -Uri "$previewUrl/api/stop" -ContentType 'application/json' -Body '{"confirm":true}' -TimeoutSec 5 | Out-Null
$timer = [Diagnostics.Stopwatch]::StartNew()
while ($timer.Elapsed.TotalSeconds -lt $TimeoutSeconds) {
  Start-Sleep -Milliseconds 200
  $responding = $false
  try { $null = Invoke-RestMethod -Uri "$previewUrl/api/health" -TimeoutSec 1; $responding = $true } catch {}
  $locked = Test-Path -LiteralPath $writerLock
  if (-not $responding -and -not $locked) { Write-Output 'Explorer stopped cleanly; requests drained and its workspace writer lock was released. Data and backups remain on G:.'; exit 0 }
  if ($locked -and $initialLock) {
    try { $currentLock = Get-Content -LiteralPath $writerLock -Raw | ConvertFrom-Json } catch {
      if (-not (Test-Path -LiteralPath $writerLock)) { continue }
      throw 'Writer lock could not be verified during shutdown. No forced termination was attempted.'
    }
    if ($currentLock.token -ne $initialLock.token) { throw 'Another workspace writer appeared during shutdown. Its process was not stopped.' }
  }
}
throw 'Explorer shutdown is still pending: its listener or writer lock remains. Wait for the active request to finish, then retry Stop. No forced termination was attempted.'
