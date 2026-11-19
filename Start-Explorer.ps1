param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$projectRoot = $PSScriptRoot
$previewUrl = 'http://127.0.0.1:48765'
$expectedData = [IO.Path]::GetFullPath((Join-Path $projectRoot 'data'))
$expectedExports = [IO.Path]::GetFullPath((Join-Path $projectRoot 'exports'))
$running = $null
try { $running = Invoke-RestMethod -Uri "$previewUrl/api/health" -TimeoutSec 2 } catch {}
if ($running) {
  if ($running.dataPath -ne $expectedData -or $running.exportPath -ne $expectedExports) { throw 'Port 48765 belongs to a different workspace or export directory. Explorer did not change it.' }
  if (-not $NoBrowser) { Start-Process $previewUrl }
  exit 0
}
$nodeCommand = Get-Command node -ErrorAction SilentlyContinue
$nodePath = if ($nodeCommand) { $nodeCommand.Source } else { 'G:\AI\Cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe' }
if (-not (Test-Path -LiteralPath $nodePath)) { throw 'Node.js 24 is required. The bundled runtime could not be found.' }
$nodeVersion = & $nodePath --version
$major = [int]($nodeVersion.TrimStart('v').Split('.')[0])
if ($major -lt 24) { throw 'Explorer requires Node.js 24 or later.' }
$workPath = Join-Path $projectRoot 'work'
New-Item -ItemType Directory -Force -Path $workPath | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$stdout = Join-Path $workPath "server-$stamp.log"
$stderr = Join-Path $workPath "server-$stamp.error.log"
$process = Start-Process -FilePath $nodePath -ArgumentList @('scripts/start-local.mjs') -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
$launchedAt = $process.StartTime
for ($attempt = 0; $attempt -lt 30; $attempt++) {
  Start-Sleep -Milliseconds 200
  try {
    $health = Invoke-RestMethod -Uri "$previewUrl/api/health" -TimeoutSec 1
    if ($health.dataPath -eq $expectedData -and $health.exportPath -eq $expectedExports) {
      if (-not $NoBrowser) { Start-Process $previewUrl }
      Write-Output "Explorer is running at $previewUrl"
      exit 0
    }
  } catch {}
  if ($process.HasExited) { break }
}
# Failed startup must not leave this launch's child behind. Never stop another process or service.
$current = Get-Process -Id $process.Id -ErrorAction SilentlyContinue
if ($current -and $current.StartTime -eq $launchedAt -and $current.Path -eq $nodePath) {
  Stop-Process -InputObject $current -Force -ErrorAction Stop
  $current.WaitForExit(5000) | Out-Null
}
throw "Explorer did not become ready. Inspect $stderr. Only the verified child from this failed launch was eligible for cleanup."
