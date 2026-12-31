# Assembles Daftar-<version>-win-x64-portable.zip from the built executable.
$ErrorActionPreference = 'Stop'
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$exe = 'src-tauri/target/release/Daftar.exe'
if (-not (Test-Path $exe)) { throw "Build output missing: $exe" }
$stage = 'out/Daftar'
New-Item -ItemType Directory -Force -Path $stage | Out-Null
Copy-Item $exe "$stage/Daftar.exe"
Set-Content "$stage/portable.flag" 'Delete this file to store data in the normal per-user location.' -Encoding utf8
(Get-Content scripts/release/README-windows.txt -Raw -Encoding utf8).Replace('{version}', $version) |
  Set-Content "$stage/README.txt" -Encoding utf8

# WebView2 Evergreen bootstrapper, shipped only when Microsoft's signature verifies.
$setup = "$stage/Install-WebView2-Runtime.exe"
Invoke-WebRequest -Uri 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $setup -UseBasicParsing
$signature = Get-AuthenticodeSignature $setup
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') {
  throw "WebView2 bootstrapper signature check failed: $($signature.Status)"
}

Compress-Archive -Path $stage -DestinationPath "out/Daftar-$version-win-x64-portable.zip" -Force
