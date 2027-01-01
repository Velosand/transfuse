# An old app from the installer updates itself.
# Usage: update-windows.ps1 OLD-setup.exe WEB VERSION PICTURES. WEB is a folder with the new version, and tests/old-app.sh makes the old app.
param([string]$Old, [string]$Web, [string]$Version, [string]$Out)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Win {
    public struct R { public int X, Y, X2, Y2; }
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr w, out R r);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr w, ref R at);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, int d, UIntPtr e);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr w);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    // Where the content of a window ends, at the bottom left.
    public static R Foot(IntPtr w) { R r; GetClientRect(w, out r); var at = new R(); at.Y = r.Y2; ClientToScreen(w, ref at); return at; }
}
'@
[void][Win]::SetProcessDPIAware()
function Shot($name) {
    $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds
    $i = New-Object Drawing.Bitmap $b.Width, $b.Height
    [Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size)
    $i.Save("$PWD\$Out\$name.png")
}
function Asked { Get-Content "$Out\server.txt" -Raw -ErrorAction SilentlyContinue }
function Fail($what) { Shot failed; Asked; Get-Process *ransfuse* | Format-List Id, Path, MainWindowTitle | Out-Host; throw "FAILED: $what" }
function WaitFor($ready) { foreach ($try in 1..300) { if (& $ready) { return $true }; Start-Sleep -Milliseconds 100 }; $false }
$server = Start-Process python "$PSScriptRoot\web.py", $Web -PassThru -WindowStyle Hidden -RedirectStandardError "$Out\server.txt"
$box = "$HOME\Transfuse"
[void](New-Item -ItemType Directory -Force $box)
[IO.File]::WriteAllText("$box\.updates", "1`n")
[IO.File]::WriteAllText("$box\.usage", "off`n")   # Answers the notice that would be in the place of the button
[IO.File]::WriteAllText("$box\Mine.http", "GET http://127.0.0.1:8766/latest`n")
# A folder that isn't the usual one, which the update has to find again.
$home_of = "$env:LOCALAPPDATA\My Apps\Transfuse"
if ((Start-Process $Old "/S /D=$home_of" -Wait -PassThru).ExitCode) { throw 'Installing the old app failed' }
Expand-Archive "$Web\v$Version\transfuse-windows-x86_64.zip" new
$want = (Get-FileHash new\Transfuse.exe).Hash
if ((Get-FileHash "$home_of\Transfuse.exe").Hash -eq $want) { throw 'The old app is the new one' }
# The app asks only once a day, so the server has to be there first.
if (!(WaitFor { curl.exe -s http://127.0.0.1:8766/latest })) { Fail 'starting the server' }
$p = Start-Process "$home_of\Transfuse.exe" -PassThru
if (!(WaitFor { $p.Refresh(); $p.MainWindowHandle -ne 0 })) { Fail 'opening the old app' }
if (!(WaitFor { [regex]::Matches((Asked), 'GET /latest').Count -ge 2 })) { Fail 'asking for a new version' }
Start-Sleep 3; Shot before
[void][Win]::SetForegroundWindow($p.MainWindowHandle); Start-Sleep -Milliseconds 200
$foot = [Win]::Foot($p.MainWindowHandle)
[void][Win]::SetCursorPos($foot.X + 120, $foot.Y - 59); Start-Sleep -Milliseconds 100
[Win]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 50; [Win]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
if (!(WaitFor { $p.HasExited })) { Fail 'closing the old app' }
if (!(WaitFor { $script:q = Get-Process Transfuse -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0; $q })) { Fail 'opening the new app' }
Start-Sleep 2; Shot after
if ($q.Path -ne "$home_of\Transfuse.exe") { Fail "updating in the same folder, not $($q.Path)" }
if ((Get-FileHash "$home_of\Transfuse.exe").Hash -ne $want) { Fail 'putting the new app in place' }
if (!(Test-Path "$box\Mine.http")) { Fail 'keeping the requests' }
[void]$q.CloseMainWindow(); [void]$q.WaitForExit(10000)
Stop-Process $server
'RESULT the update worked'
