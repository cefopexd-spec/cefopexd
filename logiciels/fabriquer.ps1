# =============================================
# LOGICIELS CEFOPEXD — fabrication sur l'ordinateur du centre
# Utilisation (PowerShell, depuis le dossier CEFOPEXD) :
#     powershell -ExecutionPolicy Bypass -File logiciels\fabriquer.ps1
# Résultat : dossier « Logiciels CeFoPExD\CeFoPExD Live\<version> » avec l'installateur Windows et l'APK Android.
# Outils utilisés : Node.js, Java 21 et le SDK Android installés dans C:\Users\User\outils
# =============================================
$ErrorActionPreference = "Stop"
$racine = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$live = Join-Path $racine "logiciels\cefopexd-live"
$version = (Get-Content (Join-Path $live "bureau\package.json") -Raw | ConvertFrom-Json).version
$sortie = Join-Path $racine "Logiciels CeFoPExD\CeFoPExD Live\$version"
New-Item -ItemType Directory -Force $sortie | Out-Null

$env:JAVA_HOME = "C:\Users\User\outils\jdk-21"
$env:ANDROID_HOME = "C:\Users\User\outils\android-sdk"
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
$env:CSC_IDENTITY_AUTO_DISCOVERY = "false"

Write-Host "== CeFoPExD Live $version : Windows ==" -ForegroundColor Cyan
Push-Location (Join-Path $live "bureau")
npx electron-builder --win --x64 --publish never
Copy-Item "dist\CeFoPExD-Live-Windows-x64-$version.exe" $sortie -Force
Pop-Location

Write-Host "== CeFoPExD Live $version : Android ==" -ForegroundColor Cyan
Push-Location (Join-Path $live "android")
npx cap sync android
Push-Location "android"
.\gradlew.bat assembleRelease --no-daemon
Copy-Item "app\build\outputs\apk\release\app-release.apk" (Join-Path $sortie "CeFoPExD-Live-Android-$version.apk") -Force
Pop-Location
Pop-Location

Write-Host "Terminé : $sortie" -ForegroundColor Green
Get-ChildItem $sortie | Select-Object Name, @{ n = "Taille (Mo)"; e = { [math]::Round($_.Length / 1MB, 1) } }
