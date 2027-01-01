$ErrorActionPreference = 'Stop'

$packageArgs = @{
  packageName    = $env:ChocolateyPackageName
  fileType       = 'msi'
  url64bit       = 'https://github.com/s-kris/transfuse/releases/download/v@VERSION@/transfuse-windows-x86_64.msi'
  checksum64     = '@MSI@'
  checksumType64 = 'sha256'
  silentArgs     = '/qn /norestart'
  validExitCodes = @(0, 3010, 1641)
  softwareName   = 'Transfuse'
}

Install-ChocolateyPackage @packageArgs
