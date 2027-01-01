# A window with a file to drag, like one of Explorer. $env:DRAG_FILE is the file.
Add-Type -AssemblyName System.Windows.Forms
$window = New-Object Windows.Forms.Form -Property @{ Text = 'Files to drag'; TopMost = $true }
$window.Add_MouseDown({
    $data = New-Object Windows.Forms.DataObject
    $data.SetData('FileDrop', [string[]]@($env:DRAG_FILE))
    [void]$window.DoDragDrop($data, 'Copy')
})
[void]$window.ShowDialog()
