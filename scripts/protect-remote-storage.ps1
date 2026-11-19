#requires -Version 7.0
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Directory,
    [ValidateSet('Harden','Repair')][string]$Mode='Harden',
    [ValidateRange(1,4096)][int]$MaxEntries=4096,
    [ValidateRange(1,24)][int]$MaxDepth=24,
    [ValidateRange(1,65535)][int]$GatewayPort=48767
)
$ErrorActionPreference='Stop'
if(-not $IsWindows){throw 'Windows private-storage operations require Windows PowerShell 7.'}
$appRoot=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')).TrimEnd('\')
$root=[IO.Path]::GetFullPath($Directory).TrimEnd('\')
$production=Join-Path $appRoot 'remote'
$work=Join-Path $appRoot 'work'
$isProduction=$root.Equals($production,[StringComparison]::OrdinalIgnoreCase) -or $root.StartsWith($production+'\',[StringComparison]::OrdinalIgnoreCase)
$isFixture=$false
if($root.StartsWith($work+'\',[StringComparison]::OrdinalIgnoreCase)){
    $first=$root.Substring($work.Length+1).Split('\')[0]
    $isFixture=$first.StartsWith('remote-check-',[StringComparison]::OrdinalIgnoreCase)
}
if(-not $isProduction -and -not $isFixture){throw 'Private storage must be the project remote tree or an isolated work/remote-check-* fixture.'}
if($isProduction -and $GatewayPort -ne 48767){throw 'Production gateway port is fixed.'}
if($isFixture -and $Mode -eq 'Repair' -and $GatewayPort -in @(48765,48766,48767)){throw 'Fixture repair cannot inspect a production port.'}
if($root -notmatch '^[A-Za-z]:\\'){throw 'A physical local drive path is required.'}

function Assert-PhysicalPath([string]$Value){
    $full=[IO.Path]::GetFullPath($Value)
    $current=[IO.Path]::GetPathRoot($full)
    foreach($part in $full.Substring($current.Length).Split('\',[StringSplitOptions]::RemoveEmptyEntries)){
        $current=Join-Path $current $part
        $attributes=[IO.File]::GetAttributes($current)
        if(($attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0){throw "Reparse points are forbidden in private storage: $current"}
    }
}
function Read-SafeItem([string]$Value){
    Assert-PhysicalPath $Value
    $item=Get-Item -LiteralPath $Value -Force
    if($item.LinkType -eq 'HardLink'){throw "Hard-linked private files are forbidden: $Value"}
    if(-not $item.PSIsContainer -and -not ($item -is [IO.FileInfo])){throw 'Private storage accepts ordinary directories and files only.'}
    return $item
}
Assert-PhysicalPath $root
if(-not [IO.Directory]::Exists($root)){throw 'Private storage directory must already exist.'}
$nodes=[Collections.Generic.List[object]]::new()
$pending=[Collections.Generic.Stack[object]]::new()
$pending.Push(@{Path=$root;Depth=0})
while($pending.Count){
    $next=$pending.Pop()
    if($next.Depth -gt $MaxDepth){throw 'Private storage exceeds the bounded directory depth.'}
    $item=Read-SafeItem $next.Path
    $nodes.Add(@{Path=$item.FullName;Directory=[bool]$item.PSIsContainer})
    if($nodes.Count -gt $MaxEntries){throw 'Private storage exceeds the bounded entry count.'}
    if($item.PSIsContainer){
        foreach($child in [IO.Directory]::EnumerateFileSystemEntries($item.FullName)){
            $pending.Push(@{Path=$child;Depth=$next.Depth+1})
            if($pending.Count+$nodes.Count -gt $MaxEntries){throw 'Private storage exceeds the bounded entry count.'}
        }
    }
}
$currentSid=[Security.Principal.WindowsIdentity]::GetCurrent().User
$systemSid=[Security.Principal.SecurityIdentifier]::new('S-1-5-18')
$allowed=@($currentSid.Value,'S-1-5-18')|Select-Object -Unique
function Assert-ExactAcl([string]$Value,[bool]$IsDirectory){
    $acl=Get-Acl -LiteralPath $Value
    if(-not $acl.AreAccessRulesProtected -or $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $currentSid.Value){throw "Private ACL owner/protection did not verify: $Value"}
    $rules=@($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
    if($rules.Count -ne $allowed.Count){throw "Unexpected access rules remain on private storage: $Value"}
    $seen=@()
    foreach($rule in $rules){
        $expectedInheritance=if($IsDirectory){[Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'}else{[Security.AccessControl.InheritanceFlags]::None}
        if($rule.IdentityReference.Value -notin $allowed -or $rule.IdentityReference.Value -in $seen -or $rule.IsInherited -or $rule.AccessControlType -ne 'Allow' -or $rule.FileSystemRights -ne [Security.AccessControl.FileSystemRights]::FullControl -or $rule.InheritanceFlags -ne $expectedInheritance -or $rule.PropagationFlags -ne [Security.AccessControl.PropagationFlags]::None){throw "Private ACL contains an unexpected grant: $Value"}
        $seen+=$rule.IdentityReference.Value
    }
}
# A fresh DACL discards explicit grants too; inheritance removal alone cannot do that.
foreach($node in $nodes){
    $null=Read-SafeItem $node.Path
    $security=if($node.Directory){[Security.AccessControl.DirectorySecurity]::new()}else{[Security.AccessControl.FileSecurity]::new()}
    $security.SetOwner($currentSid)
    $security.SetAccessRuleProtection($true,$false)
    $inheritance=if($node.Directory){[Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'}else{[Security.AccessControl.InheritanceFlags]::None}
    foreach($sid in $allowed){
        $identity=[Security.Principal.SecurityIdentifier]::new($sid)
        $rule=[Security.AccessControl.FileSystemAccessRule]::new($identity,[Security.AccessControl.FileSystemRights]::FullControl,$inheritance,[Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow)
        $null=$security.AddAccessRule($rule)
    }
    if($node.Directory){[IO.FileSystemAclExtensions]::SetAccessControl([IO.DirectoryInfo]::new($node.Path),[Security.AccessControl.DirectorySecurity]$security)}
    else{[IO.FileSystemAclExtensions]::SetAccessControl([IO.FileInfo]::new($node.Path),[Security.AccessControl.FileSecurity]$security)}
}
foreach($node in $nodes){$null=Read-SafeItem $node.Path;Assert-ExactAcl $node.Path $node.Directory}
if($Mode -eq 'Harden'){
    @{ok=$true;directory=$root;entries=$nodes.Count;ownerSid=$currentSid.Value}|ConvertTo-Json -Compress
    exit 0
}

# Rare, explicit offline repair. An OS-held exclusive guard serializes repair tools,
# including recovery after a previous repair process died. It is not a PID lock.
$guard=$null;$markerOwned=$false
$marker=Join-Path $root '.auth-repair.json'
$repairId=[Guid]::NewGuid().ToString('N')
$held=[Collections.Generic.List[object]]::new()
$removed=[Collections.Generic.List[string]]::new()
$archives=[Collections.Generic.List[string]]::new()
function Is-LivePid($Value){
    if($Value -isnot [long] -and $Value -isnot [int]){return $false}
    if($Value -lt 1 -or $Value -gt [int]::MaxValue){return $false}
    try{$process=[Diagnostics.Process]::GetProcessById([int]$Value);return -not $process.HasExited}catch [ArgumentException]{return $false}
}
try{
    $guardPath=Join-Path $root '.auth-repair.guard'
    if([IO.File]::Exists($guardPath)){$null=Read-SafeItem $guardPath}
    try{$guard=[IO.File]::Open($guardPath,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)}catch{throw 'Another repair holds the exclusive guard. Nothing was repaired.'}
    if([IO.File]::Exists($marker)){
        $null=Read-SafeItem $marker
        $old=$null;try{$old=[IO.File]::ReadAllText($marker)|ConvertFrom-Json}catch{}
        if($old -and (Is-LivePid $old.pid)){throw 'A live repair owner remains. Nothing was repaired.'}
    }
    $temporary=Join-Path $root ('.repair-marker-'+[Guid]::NewGuid().ToString('N')+'.tmp')
    try{
        $bytes=[Text.Encoding]::UTF8.GetBytes((@{pid=$PID;id=$repairId}|ConvertTo-Json -Compress))
        $stream=[IO.File]::Open($temporary,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
        try{$stream.Write($bytes,0,$bytes.Length);$stream.Flush($true)}finally{$stream.Dispose()}
        [IO.File]::Move($temporary,$marker,$true);$markerOwned=$true
    }finally{if([IO.File]::Exists($temporary)){[IO.File]::Delete($temporary)}}
    foreach($name in @('.gateway.lock','.auth.lock')){
        $lockPath=Join-Path $root $name
        if(-not [IO.File]::Exists($lockPath)){continue}
        $null=Read-SafeItem $lockPath
        try{$stream=[IO.File]::Open($lockPath,[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)}catch{throw "A live writer or gateway holds $name open. Nothing was repaired."}
        $record=@{Name=$name;Path=$lockPath;Stream=$stream;Bytes=$null;Created=[IO.File]::GetCreationTimeUtc($lockPath)}
        $held.Add($record)
        if($stream.Length -gt 4096){throw 'Lock metadata is too large for scoped repair. Nothing was repaired.'}
        $bytes=[byte[]]::new([int]$stream.Length)
        $offset=0
        while($offset -lt $bytes.Length){$count=$stream.Read($bytes,$offset,$bytes.Length-$offset);if($count -eq 0){throw 'Lock metadata changed while being read.'};$offset+=$count}
        $record.Bytes=$bytes
        $owner=$null
        try{$owner=[Text.Encoding]::UTF8.GetString($bytes)|ConvertFrom-Json}catch{}
        if($owner -and (Is-LivePid $owner.pid)){throw "A live owner is recorded in $name. Nothing was repaired."}
    }
    $listeners=[Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
    if(@($listeners|Where-Object Port -eq $GatewayPort).Count){throw 'A gateway listener is still active. Stop it normally before repair; nothing was repaired.'}
    foreach($record in $held){
        $archive=Join-Path $root ('recovered-'+$record.Name.TrimStart('.')+'-'+[Guid]::NewGuid().ToString('N')+'.bin')
        $archiveStream=[IO.File]::Open($archive,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
        try{$archiveStream.Write($record.Bytes,0,$record.Bytes.Length);$archiveStream.Flush($true)}finally{$archiveStream.Dispose()}
        $archives.Add([IO.Path]::GetFileName($archive))
        $record.Stream.Dispose();$record.Stream=$null
        $null=Read-SafeItem $record.Path
        $currentBytes=[IO.File]::ReadAllBytes($record.Path)
        if([IO.File]::GetCreationTimeUtc($record.Path) -ne $record.Created -or [Convert]::ToBase64String($currentBytes) -ne [Convert]::ToBase64String($record.Bytes)){throw 'Lock identity changed during repair; it was not removed.'}
        [IO.File]::Delete($record.Path);$removed.Add($record.Name)
    }
    @{ok=$true;repaired=($removed.Count -gt 0);removed=@($removed);archives=@($archives);authStorePreserved=$true}|ConvertTo-Json -Compress
}finally{
    foreach($record in $held){if($record.Stream){$record.Stream.Dispose()}}
    if($markerOwned){
        try{$current=[IO.File]::ReadAllText($marker)|ConvertFrom-Json;if($current.id -eq $repairId){[IO.File]::Delete($marker)}}catch{}
    }
    if($guard){$guard.Dispose()}
}
