# Run from the repository root. Requires a logged-in Windows desktop.
param([string]$Evidence, [switch]$Viewer,
    [ValidateSet('startup','create','restore','workload','limits','protect','recover','reference','embed','portable','draft','boundary','imageedit','imagerecover','enhance','enhancerecover','noise','noiserecover','background','backgroundrecover','quantize','quantizerecover','separate','separaterecover','combined','combinedrecover','combinedlimit','versions','trace')][string]$Audit)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

# MainWindowHandle may cache a transient, untitled startup window.
function Find-StitchWindow([int]$ProcessId) {
    $byId = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::ProcessIdProperty, $ProcessId)
    $byTitle = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::NameProperty, 'STITCH OS')
    $filter = [System.Windows.Automation.AndCondition]::new($byId, $byTitle)
    [System.Windows.Automation.AutomationElement]::RootElement.FindFirst(
        [System.Windows.Automation.TreeScope]::Children, $filter)
}

$exe = Join-Path $PWD 'frontend\src-tauri\target\debug\stitch-os.exe'
if (Get-Process -Name 'stitch-os' -ErrorAction SilentlyContinue) {
    throw 'Close existing STITCH OS instances before this smoke test.'
}

$logs = Join-Path ([IO.Path]::GetTempPath()) ("stitch-test-" + [guid]::NewGuid())
if ($Evidence) {
    $stage = if ($Viewer) { 'relaunch' } else { 'startup' }
    if ($Audit) {
        $stage = $Audit
        $run = Split-Path -Leaf $Evidence
        $prefix = if ($Audit -in 'reference','embed','portable','draft','boundary','imageedit','imagerecover','enhance','enhancerecover','noise','noiserecover','background','backgroundrecover','quantize','quantizerecover','separate','separaterecover','combined','combinedrecover','combinedlimit','versions','trace') { 'reference' } else { 'phase02' }
        if ($run -notmatch "^$prefix-[a-f0-9]{32}$" -or
            (Split-Path -Parent $Evidence) -ne (Join-Path $PWD '.tools') -or
            ($Viewer.IsPresent -eq ($Audit -eq 'startup'))) { throw 'Invalid audit invocation' }
    }
    $logs = Join-Path $Evidence $stage
}
New-Item -ItemType Directory $logs | Out-Null
Write-Output "Smoke test logs in $logs"
# Hold an exclusive handle on a new file to simulate an unavailable database.
$db = Join-Path $logs 'probe.sqlite3'
$lock = $null
if (!$Viewer) { $lock = [IO.File]::Open($db, 'CreateNew', 'ReadWrite', 'None') }
$oldArguments = $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
$oldDatabase = $env:STITCH_DATABASE
$oldEnvironment = $env:STITCH_ENV
$window = $null
$native = $null
$launcher = $null
try {
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--force-renderer-accessibility'
    if ($Viewer) {
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
        $listener.Start()
        $port = $listener.LocalEndpoint.Port
        $listener.Stop()
        $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS += " --remote-debugging-address=127.0.0.1 --remote-debugging-port=$port"
    }
    $env:STITCH_DATABASE = $db
    $env:STITCH_ENV = 'test'
    $arguments = @('scripts/desktop.mjs','--no-watch')
    if ($Audit) {
        $identity = "app.stitchos.$run"
        Set-Content -LiteralPath "$logs\audit.json" -Encoding ASCII -Value (
            @{ identifier = $identity } | ConvertTo-Json)
        $arguments += @('--config',"../.tools/$run/$stage/audit.json")
    }
    $launcher = Start-Process -FilePath (Get-Command node.exe).Source -WindowStyle Hidden `
        -WorkingDirectory $PWD.Path -ArgumentList $arguments `
        -RedirectStandardOutput "$logs\desktop.out.log" -RedirectStandardError "$logs\desktop.err.log" -PassThru
    $deadline = (Get-Date).AddMinutes(25)
    do {
        Start-Sleep -Seconds 2
        $window = Get-Process -Name 'stitch-os' -ErrorAction SilentlyContinue |
            Where-Object { $_.Path -eq $exe -and $_.StartTime -ge $launcher.StartTime } |
            Select-Object -First 1
        if ($window) { $native = Find-StitchWindow $window.Id }
    } until ($native -or $launcher.HasExited -or (Get-Date) -gt $deadline)
    if (!$native) { throw 'No native window found. Inspect the desktop logs.' }
    $control = $native.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern)
    $control.SetWindowVisualState([System.Windows.Automation.WindowVisualState]::Normal)

    if ($Viewer) {
        if ($Audit) {
            node tests/phase02.mjs $Evidence $port $window.Id $Audit $native.Current.NativeWindowHandle
        } else {
            node tests/phase01.mjs $Evidence $port $window.Id
        }
        if ($LASTEXITCODE) { throw 'WebView2 trajectory or native save check failed.' }
    } else {
    $deadline = (Get-Date).AddMinutes(3)
    $retried = $false
    do {
        Start-Sleep -Seconds 2
        $elements = $native.FindAll([System.Windows.Automation.TreeScope]::Descendants,
            [System.Windows.Automation.Condition]::TrueCondition)
        $names = @($elements | ForEach-Object { $_.Current.Name } | Where-Object { $_ })
        if ($retried -and ($names -eq 'Connected').Count -eq 2) { break }
        if (!$retried -and $names -contains 'Disconnected' -and $names -contains 'Connected') {
            Write-Output ($names -join ' | ')
            $button = $elements | Where-Object {
                $_.Current.Name -eq 'Retry connection' -and
                $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button
            } | Select-Object -First 1
            if ($button) {
                $lock.Dispose()
                $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
                $retried = $true
            }
        }
    } until ((Get-Date) -gt $deadline)
    Write-Output ($names -join ' | ')
    if (!$retried -or ($names -eq 'Connected').Count -ne 2) { throw 'Database recovery failed' }
    }
} finally {
    if ($lock) { $lock.Dispose() }
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = $oldArguments
    $env:STITCH_DATABASE = $oldDatabase
    $env:STITCH_ENV = $oldEnvironment
    if ($Viewer -and $window -and !$window.HasExited) {
        try { & "$PSScriptRoot\phase01-save.ps1" -AppId $window.Id -Cancel -IfOpen }
        catch { Write-Warning $_ }
    }
    if ($window -and !$window.HasExited) {
        if ($native) {
            try { $native.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close() }
            catch [System.Windows.Automation.ElementNotAvailableException] {
                # Recovery tests destroy the WebView before the desktop process exits.
                if (!$window.WaitForExit(30000)) { throw }
            }
        } else {
            $window.Refresh()
            [void]$window.CloseMainWindow()
        }
        if (!$window.WaitForExit(30000)) { throw 'Window did not close' }
    }
    if ($launcher -and !$launcher.WaitForExit(20000)) { throw 'Development launcher still running' }
    if ($Evidence -and (Test-Path -LiteralPath $db)) { Remove-Item -LiteralPath $db }
}
$shutdown = Select-String -LiteralPath "$logs\desktop.err.log" -Pattern 'Backend stopped'
$expected = if ($Viewer) { 1 } else { 2 }
$started = Select-String -LiteralPath "$logs\desktop.err.log" -Pattern 'Started server process \[(\d+)\]'
if ($started.Count -lt $expected -or $shutdown.Count -ne $started.Count) {
    throw 'Backend startup and shutdown counts disagree.'
}
foreach ($line in $started) {
    $childId = [int]$line.Matches[0].Groups[1].Value
    if (Get-Process -Id $childId -ErrorAction SilentlyContinue) { throw "Backend PID $childId still running" }
}
Write-Output "Desktop passed with $($shutdown.Count) clean backend shutdown(s)."
