# Automate only the Save As owned by the STITCH OS process launched by desktop.ps1.
param([int]$AppId, [string]$Evidence, [string]$Name, [switch]$Cancel, [switch]$IfOpen, [switch]$Open)
$ErrorActionPreference = 'Stop'
$exe = Join-Path $PWD 'frontend\src-tauri\target\debug\stitch-os.exe'
if ((Get-Process -Id $AppId).Path -ne $exe) { throw 'Unexpected process' }
Add-Type @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class StitchSave {
    public delegate bool Visit(IntPtr window,IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(Visit callback,IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h,Visit callback,IntPtr data);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint id);
    [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h,StringBuilder name,int size);
    [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h,int id);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h,int msg,IntPtr w,string s);
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,int msg,IntPtr w,IntPtr l);
    static string Class(IntPtr h){
        var s=new StringBuilder(64);
        GetClassName(h,s,s.Capacity);
        return s.ToString();
    }
    public static IntPtr Dialog(uint pid){
        IntPtr found=IntPtr.Zero;
        EnumWindows((h,d)=>{
            uint id;
            GetWindowThreadProcessId(h,out id);
            if(id==pid && Class(h)=="#32770" && IsWindowVisible(h) && GetDlgItem(h,1)!=IntPtr.Zero){found=h;return false;}
            return true;
        },IntPtr.Zero);
        return found;
    }
    public static IntPtr FileName(IntPtr dialog){
        IntPtr edit=IntPtr.Zero;
        EnumChildWindows(dialog,(h,d)=>{
            int id=GetDlgCtrlID(h);
            if((id==1001 || id==1148) && Class(h)=="Edit" && IsWindowVisible(h) && IsWindowEnabled(h)){edit=h;return false;}
            return true;
        },IntPtr.Zero);
        return edit;
    }
}
'@
$deadline = (Get-Date).AddSeconds(20)
do {
    $dialog = [StitchSave]::Dialog($AppId)
    if ($dialog -ne [IntPtr]::Zero) { break }
    if ($IfOpen) { return }
    Start-Sleep -Milliseconds 125
} until ((Get-Date) -gt $deadline)
if ($dialog -eq [IntPtr]::Zero) { throw 'Missing native Save As' }
$button = 2
if (!$Cancel) {
    $root = (Resolve-Path -LiteralPath $Evidence).Path
    $reference = (Split-Path -Leaf $root) -match '^reference-[a-f0-9]{32}$'
    $audit = $reference -or (Split-Path -Leaf $root) -match '^phase02-[a-f0-9]{32}$'
    $allowed = @('.dst','.txt')
    if ($audit) { $allowed += '.stitchos' }
    if ($Open) { $allowed = @('.stitchos','.json') }
    if ($Open -and $reference) { $allowed += @('.png','.jpg') }
    if ((Split-Path -Parent $root) -ne (Join-Path $PWD '.tools') -or
        (!$audit -and ($Open -or (Split-Path -Leaf $root) -notlike 'phase01-*')) -or
        $Name -ne [IO.Path]::GetFileName($Name) -or $Name.Contains(':') -or
        [IO.Path]::GetExtension($Name) -notin $allowed) { throw 'Unexpected evidence path' }
    $path = Join-Path $root $Name
    if ((Test-Path -LiteralPath $path) -ne $Open.IsPresent) { throw 'Unexpected test file state' }
    # The common dialog can have an OK button before its filename field exists.
    do {
        $edit = [StitchSave]::FileName($dialog)
        if ($edit -ne [IntPtr]::Zero) { break }
        Start-Sleep -Milliseconds 100
    } until ((Get-Date) -gt $deadline)
    if ($edit -eq [IntPtr]::Zero -or [StitchSave]::SendMessage($edit,12,[IntPtr]::Zero,$path) -eq [IntPtr]::Zero) {
        throw 'Cannot enter test filename'
    }
    $button = 1
    Start-Sleep -Milliseconds 250
}
if ($Open -and $reference) { [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
if (![StitchSave]::PostMessage([StitchSave]::GetDlgItem($dialog,$button),245,[IntPtr]::Zero,[IntPtr]::Zero)) {
    throw 'Cannot invoke native dialog button'
}
