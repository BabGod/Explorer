param([string]$Mode,[string]$Target,[string]$Audit)
$global:ProbeMode=$Mode
$global:ProbeAudit=$Audit
$global:ProbeStarted=[datetime]'2026-11-19T00:00:00Z'
$global:ProbeNode=(Get-Command node).Source
$global:ProbeSteps=0
$global:ProbeHealthCalls=0
$global:ProbeRoot=Split-Path -Parent $Target
function Record-Probe($kind,$value) { [IO.File]::AppendAllText($global:ProbeAudit,(@{kind=$kind;value=$value}|ConvertTo-Json -Compress)+[Environment]::NewLine) }
function Invoke-RestMethod {
 param($Uri,$TimeoutSec,$Method,$ContentType,$Body)
 if($Method -eq 'Post'){Record-Probe 'stop-request' $Body;return @{stopping=$true}}
 $global:ProbeHealthCalls++
 if($global:ProbeMode -eq 'foreign' -or $global:ProbeMode -eq 'stopforeign'){return @{dataPath=(Join-Path $global:ProbeRoot 'data');exportPath='G:\WRONG-EXPORT'}}
 if($global:ProbeMode -like 'stop*' -and $global:ProbeHealthCalls -eq 1){return @{dataPath=(Join-Path $global:ProbeRoot 'data');exportPath=(Join-Path $global:ProbeRoot 'exports')}}
 throw 'Fixture listener unavailable'
}
function Start-Process {
 param($FilePath,$ArgumentList,$WorkingDirectory,$WindowStyle,$RedirectStandardOutput,$RedirectStandardError,[switch]$PassThru)
 Record-Probe 'start' @{file=$FilePath;arguments=@($ArgumentList);windowStyle=$WindowStyle}
 return [pscustomobject]@{Id=424242;StartTime=$global:ProbeStarted;HasExited=$false}
}
function Start-Sleep { param($Milliseconds) $global:ProbeSteps++;Record-Probe 'poll' $global:ProbeSteps;if($global:ProbeMode -eq 'stopheld'){Microsoft.PowerShell.Utility\Start-Sleep -Milliseconds 100} }
function Get-Process {
 param($Id,$ErrorAction)
 $when=if($global:ProbeMode -eq 'reused'){$global:ProbeStarted.AddSeconds(1)}else{$global:ProbeStarted}
 $p=[pscustomobject]@{Id=$Id;StartTime=$when;Path=$global:ProbeNode}
 $p | Add-Member ScriptMethod WaitForExit { param($Milliseconds) return $true }
 return $p
}
function Stop-Process {param($InputObject,[switch]$Force,$ErrorAction) Record-Probe 'stop-child' $InputObject.Id}
function Test-Path {
 param($LiteralPath)
 if($LiteralPath -like '*.writer.lock'){
   if($global:ProbeMode -eq 'stopdrain'){return $global:ProbeSteps -lt 3}
   return $true
 }
 return Microsoft.PowerShell.Management\Test-Path -LiteralPath $LiteralPath
}
function Get-Content {param($LiteralPath,[switch]$Raw) if($LiteralPath -like '*.writer.lock'){return '{"pid":424242,"token":"fixture-lock"}'};return Microsoft.PowerShell.Management\Get-Content -LiteralPath $LiteralPath -Raw}
if($Mode -like 'stop*'){& $Target -TimeoutSeconds 1}else{& $Target -NoBrowser}
