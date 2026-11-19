#requires -Version 7.0
param([string]$Mode,[ValidateSet('Open','Install')][string]$Operation,[string]$Target,[string]$Audit,[string]$FixtureRoot,[string]$Location='Both')
$ErrorActionPreference='Stop'
$global:ProbeMode=$Mode
$global:ProbeAudit=$Audit
$global:ProbeRoot=[IO.Path]::GetFullPath($FixtureRoot)
$global:ProbePowerShell=(Microsoft.PowerShell.Core\Get-Command pwsh.exe).Source
$global:ProbeChrome=Join-Path $global:ProbeRoot 'Fake Chrome\chrome.exe'
function Assert-ProbePath([string]$Path) {
    $resolved=[IO.Path]::GetFullPath($Path)
    if(-not $resolved.StartsWith($global:ProbeRoot+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw "Fixture write escaped its root: $resolved"}
}
function Record-Probe($Kind,$Value) {
    Assert-ProbePath $global:ProbeAudit
    [IO.File]::AppendAllText($global:ProbeAudit,(@{kind=$Kind;value=$Value}|ConvertTo-Json -Depth 8 -Compress)+[Environment]::NewLine)
}
function Get-Command {
    param($Name,$CommandType,$ErrorAction)
    if($Name -eq 'pwsh.exe'){if($global:ProbeMode -eq 'missing-pwsh'){return $null};return [pscustomobject]@{Source=$global:ProbePowerShell}}
    if($Name -eq 'chrome.exe'){if($global:ProbeMode -eq 'missing-chrome'){return $null};return [pscustomobject]@{Source=$global:ProbeChrome}}
    throw "Unexpected command lookup: $Name"
}
function Test-Path {
    param($LiteralPath,$PathType)
    if($LiteralPath -match '[\\/]chrome\.exe$'){
        if($global:ProbeMode -eq 'missing-chrome'){return $false}
        return $LiteralPath -eq $global:ProbeChrome
    }
    if($LiteralPath -match '[\\/]pwsh\.exe$' -and $global:ProbeMode -eq 'missing-pwsh'){return $false}
    if($LiteralPath -match '[\\/]Start-Explorer\.ps1$' -and $global:ProbeMode -eq 'missing-start'){return $false}
    if($LiteralPath -match '[\\/]Open-Explorer\.ps1$' -and $global:ProbeMode -eq 'missing-open'){return $false}
    if($LiteralPath -match '[\\/]explorer\.ico$' -and $global:ProbeMode -eq 'missing-icon'){return $false}
    if($LiteralPath -eq (Join-Path $global:ProbeRoot 'Programs') -and $global:ProbeMode -eq 'missing-folder'){return $false}
    if($PathType){return Microsoft.PowerShell.Management\Test-Path -LiteralPath $LiteralPath -PathType $PathType}
    return Microsoft.PowerShell.Management\Test-Path -LiteralPath $LiteralPath
}
function Start-Process {
    param($FilePath,$ArgumentList,$WorkingDirectory,$WindowStyle,$RedirectStandardOutput,$RedirectStandardError,[switch]$PassThru)
    $isChrome=$FilePath -eq $global:ProbeChrome
    Record-Probe $(if($isChrome){'chrome-start'}else{'helper-start'}) @{file=$FilePath;arguments=@($ArgumentList);workingDirectory=$WorkingDirectory;windowStyle=[string]$WindowStyle}
    if($isChrome){
        if($global:ProbeMode -eq 'chrome-error'){throw 'Fixture Chrome launch failed'}
        return $null
    }
    if($global:ProbeMode -eq 'helper-start-error'){throw 'Fixture helper start failed'}
    if($global:ProbeMode -eq 'native-arguments'){
        Assert-ProbePath ([WildcardPattern]::Unescape($RedirectStandardOutput))
        Assert-ProbePath ([WildcardPattern]::Unescape($RedirectStandardError))
        try { return Microsoft.PowerShell.Management\Start-Process -FilePath $FilePath -ArgumentList $ArgumentList -WorkingDirectory $WorkingDirectory -WindowStyle Hidden -RedirectStandardOutput $RedirectStandardOutput -RedirectStandardError $RedirectStandardError -PassThru } catch { Record-Probe 'native-error' @{message=$_.Exception.ToString();cwdExists=[IO.Directory]::Exists($WorkingDirectory);exeExists=[IO.File]::Exists($FilePath);outParentExists=[IO.Directory]::Exists([IO.Path]::GetDirectoryName($RedirectStandardOutput))};throw }
    }
    $exitCode=if($global:ProbeMode -eq 'helper-failure'){11}else{0}
    $process=[pscustomobject]@{Id=987654;ExitCode=$exitCode}
    $process|Add-Member ScriptMethod WaitForExit {
        param($Milliseconds)
        Record-Probe 'helper-wait' $Milliseconds
        return $global:ProbeMode -ne 'helper-timeout'
    }
    return $process
}
function Invoke-RestMethod {
    param($Uri,$TimeoutSec)
    Record-Probe 'health' @{uri=$Uri;timeout=$TimeoutSec}
    if($global:ProbeMode -eq 'health-down'){throw 'Fixture listener unavailable'}
    return @{ok=($global:ProbeMode -ne 'health-not-ok');dataPath=(Join-Path $global:ProbeRoot 'data');exportPath=$(if($global:ProbeMode -eq 'foreign-health'){'G:\unrelated\exports'}else{Join-Path $global:ProbeRoot 'exports'})}
}
function New-Object {
    param($ComObject)
    if($ComObject -ne 'WScript.Shell'){throw "Unexpected COM request: $ComObject"}
    if($global:ProbeMode -eq 'com-error'){throw 'Fixture COM unavailable'}
    $folders=[pscustomobject]@{}
    $folders|Add-Member ScriptMethod Item {
        param($Name)
        if($global:ProbeMode -eq 'empty-folder'){return ''}
        if($Name -eq 'Desktop'){return Join-Path $global:ProbeRoot 'Desktop'}
        if($Name -eq 'Programs'){return Join-Path $global:ProbeRoot 'Programs'}
        throw "Unexpected special folder: $Name"
    }
    $shell=[pscustomobject]@{SpecialFolders=$folders}
    $shell|Add-Member ScriptMethod Popup {
        param($Text,$Seconds,$Title,$Flags)
        Record-Probe 'error-popup' @{message=$Text;title=$Title;flags=$Flags}
        return 1
    }
    $shell|Add-Member ScriptMethod CreateShortcut {
        param($Path)
        Assert-ProbePath $Path
        Record-Probe 'link-read' $Path
        $properties=@{TargetPath='';Arguments='';WorkingDirectory='';IconLocation='';Description='';WindowStyle=0;LinkPath=$Path}
        if([IO.File]::Exists($Path)){
            $stored=[IO.File]::ReadAllText($Path)|ConvertFrom-Json
            foreach($name in @('TargetPath','Arguments','WorkingDirectory','IconLocation','Description','WindowStyle')){$properties[$name]=$stored.$name}
        }
        $link=[pscustomobject]$properties
        $link|Add-Member ScriptMethod Save {
            Assert-ProbePath $this.LinkPath
            Record-Probe 'link-save' @{path=$this.LinkPath;target=$this.TargetPath;arguments=$this.Arguments;workingDirectory=$this.WorkingDirectory;icon=$this.IconLocation;description=$this.Description;windowStyle=$this.WindowStyle}
            if($global:ProbeMode -eq 'save-error'){throw 'Fixture shortcut save denied'}
            if($global:ProbeMode -eq 'save-missing'){return}
            if($global:ProbeMode -eq 'save-corrupt'){$this.IconLocation='wrong.ico,0'}
            [IO.File]::WriteAllText($this.LinkPath,($this|Select-Object TargetPath,Arguments,WorkingDirectory,IconLocation,Description,WindowStyle|ConvertTo-Json -Compress))
        }
        return $link
    }
    return $shell
}
function Write-Error {param($Message,$ErrorAction) Record-Probe 'reported-error' $Message; [Console]::Error.WriteLine($Message)}
function Stop-Process {throw 'No process may be stopped by the desktop launcher fixture'}
if($Operation -eq 'Open'){& $Target}
elseif($Mode -eq 'whatif'){& $Target -Location $Location -WhatIf}
else{& $Target -Location $Location}

exit $LASTEXITCODE
