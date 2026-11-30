<#
.SYNOPSIS
  Baut die signierte Release-APK des ToDo-Planers (docs/OPERATIONS.md, "Android-Release").

.DESCRIPTION
  Die Signatur kommt nur aus den Umgebungsvariablen TODO_KEYSTORE_PATH, TODO_KEYSTORE_PASSWORD,
  TODO_KEY_ALIAS und TODO_KEY_PASSWORD. Fehlt eine, fragt das Skript danach, Passwörter verdeckt.
  Die vom Skript gesetzten Variablen gelten nur für den Gradle-Aufruf und werden danach wieder
  entfernt. Passwörter erscheinen nie in der Ausgabe, in Dateien oder im Verlauf.

  Danach prüft das Skript die Signatur mit apksigner und gibt Pfad, Version und den SHA-256 des
  Zertifikats aus.

  Aufruf aus dem Repo-Wurzelordner:  powershell -NoProfile -File android\release.ps1
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$signingNames = @('TODO_KEYSTORE_PATH', 'TODO_KEYSTORE_PASSWORD', 'TODO_KEY_ALIAS', 'TODO_KEY_PASSWORD')
$androidDir = $PSScriptRoot
$repoRoot = (Resolve-Path -LiteralPath (Join-Path $androidDir '..')).Path
$apk = Join-Path $androidDir 'app\build\outputs\apk\release\app-release.apk'

# Was vorher schon gesetzt war, bleibt danach so; nur selbst Gesetztes wird wieder entfernt.
$setByScript = New-Object System.Collections.Generic.List[string]
$previousPath = $env:PATH
$previousJavaHome = $env:JAVA_HOME

function Test-EnvSet([string]$name) {
    $value = [Environment]::GetEnvironmentVariable($name, 'Process')
    return -not [string]::IsNullOrWhiteSpace($value)
}

function Set-ScriptEnv([string]$name, [string]$value) {
    [Environment]::SetEnvironmentVariable($name, $value, 'Process')
    $setByScript.Add($name)
}

function Read-Secret([string]$prompt) {
    $secure = Read-Host -Prompt $prompt -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
        return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
}

function Find-BuildTool([string]$sdk, [string]$tool) {
    $dir = Join-Path $sdk 'build-tools'
    if (-not (Test-Path -LiteralPath $dir)) { throw "Android-SDK nicht gefunden: $dir (ANDROID_HOME setzen)." }
    $versions = Get-ChildItem -LiteralPath $dir -Directory |
        Where-Object { $_.Name -match '^\d+(\.\d+)*$' } |
        Sort-Object { [version]$_.Name } -Descending
    foreach ($v in $versions) {
        $candidate = Join-Path $v.FullName $tool
        if (Test-Path -LiteralPath $candidate) { return $candidate }
    }
    throw "$tool nicht gefunden unter $dir."
}

try {
try {
    # --- Schlüsseldatei und Alias -------------------------------------------------------------
    if (-not (Test-EnvSet 'TODO_KEYSTORE_PATH')) {
        $default = Join-Path $env:USERPROFILE '.todo-planer\release.jks'
        $answer = Read-Host -Prompt "Schlüsseldatei [$default]"
        Set-ScriptEnv 'TODO_KEYSTORE_PATH' $(if ($answer) { $answer.Trim('"') } else { $default })
    }
    if (-not (Test-Path -LiteralPath $env:TODO_KEYSTORE_PATH -PathType Leaf)) {
        throw "Schlüsseldatei nicht gefunden: $env:TODO_KEYSTORE_PATH"
    }
    $keystore = (Resolve-Path -LiteralPath $env:TODO_KEYSTORE_PATH).Path
    if ($keystore.StartsWith($repoRoot + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Die Schlüsseldatei liegt im Repo. Bitte außerhalb ablegen, z. B. unter %USERPROFILE%\.todo-planer\.'
    }
    if (-not (Test-EnvSet 'TODO_KEY_ALIAS')) {
        $alias = Read-Host -Prompt 'Alias des Schlüssels [todo-planer]'
        Set-ScriptEnv 'TODO_KEY_ALIAS' $(if ($alias) { $alias } else { 'todo-planer' })
    }

    # --- Passwörter, verdeckt -----------------------------------------------------------------
    if (-not (Test-EnvSet 'TODO_KEYSTORE_PASSWORD')) {
        $storePassword = Read-Secret 'Passwort der Schlüsseldatei'
        if (-not $storePassword) {
            # Manche eingebetteten Terminals liefern bei -AsSecureString nichts zurück (2026-11-24 im
            # Terminal der Claude-App beobachtet). Dann das Passwort im Windows-Dialog abfragen.
            Write-Host 'Keine Eingabe angekommen. Bitte das Passwort im Windows-Dialog eingeben.'
            $credential = Get-Credential -UserName 'Schlüsseldatei' -Message 'Passwort der Schlüsseldatei (ToDo-Planer)'
            if ($credential) { $storePassword = $credential.GetNetworkCredential().Password }
            Remove-Variable credential -ErrorAction SilentlyContinue
        }
        if (-not $storePassword) {
            throw 'Kein Passwort für die Schlüsseldatei erhalten. Abgebrochen, bevor gebaut wurde.'
        }
        Set-ScriptEnv 'TODO_KEYSTORE_PASSWORD' $storePassword
        Remove-Variable storePassword
    }
    if (-not (Test-EnvSet 'TODO_KEY_PASSWORD')) {
        $keyPassword = Read-Secret 'Passwort des Schlüssels (Enter = wie Schlüsseldatei)'
        if (-not $keyPassword) { $keyPassword = $env:TODO_KEYSTORE_PASSWORD }
        Set-ScriptEnv 'TODO_KEY_PASSWORD' $keyPassword
        Remove-Variable keyPassword
    }

    # --- Werkzeuge ----------------------------------------------------------------------------
    if (-not $env:JAVA_HOME) { $env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr' }
    if (-not (Test-Path -LiteralPath (Join-Path $env:JAVA_HOME 'bin\java.exe'))) {
        throw "Java nicht gefunden unter $env:JAVA_HOME (JAVA_HOME setzen)."
    }
    $env:PATH = (Join-Path $env:JAVA_HOME 'bin') + ';' + $env:PATH
    $sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }

    # --- Bauen --------------------------------------------------------------------------------
    # Ohne Gradle-Daemon und mit Kotlin im selben Prozess: Kein Hintergrundprozess behält die
    # Variablen nach dem Build.
    if (Test-Path -LiteralPath $apk) { Remove-Item -LiteralPath $apk }
    Push-Location $androidDir
    try {
        & .\gradlew.bat --no-daemon --console=plain '-Pkotlin.compiler.execution.strategy=in-process' ':app:assembleRelease'
        if ($LASTEXITCODE -ne 0) { throw "Gradle-Build fehlgeschlagen (Exit-Code $LASTEXITCODE)." }
    } finally {
        Pop-Location
    }
} finally {
    foreach ($name in $setByScript) { [Environment]::SetEnvironmentVariable($name, $null, 'Process') }
}

    # --- Prüfen -------------------------------------------------------------------------------
    if (-not (Test-Path -LiteralPath $apk)) { throw "APK fehlt: $apk" }
    $apksigner = Find-BuildTool $sdk 'apksigner.bat'
    $aapt2 = Find-BuildTool $sdk 'aapt2.exe'

    $verify = & $apksigner verify --verbose --print-certs $apk 2>&1 | ForEach-Object { "$_" }
    if ($LASTEXITCODE -ne 0) {
        $verify | ForEach-Object { Write-Host $_ }
        throw 'apksigner verify: Signatur ungültig.'
    }
    $digestLine = $verify | Where-Object { $_ -match 'certificate SHA-256 digest:\s*([0-9a-fA-F]{64})' } | Select-Object -First 1
    if (-not $digestLine) { throw 'apksigner: SHA-256 des Zertifikats nicht gefunden.' }
    $null = $digestLine -match 'certificate SHA-256 digest:\s*([0-9a-fA-F]{64})'
    $sha256 = (($Matches[1].ToUpper() -split '(..)' | Where-Object { $_ }) -join ':')
    $schemes = $verify | Where-Object { $_ -match '^Verified using v\d.*: true$' }

    $package = & $aapt2 dump badging $apk 2>$null | Where-Object { $_ -like 'package:*' } | Select-Object -First 1
    $versionName = if ($package -match "versionName='([^']*)'") { $Matches[1] } else { '?' }
    $versionCode = if ($package -match "versionCode='([^']*)'") { $Matches[1] } else { '?' }
    $sizeMb = '{0:N1}' -f ((Get-Item -LiteralPath $apk).Length / 1MB)

    Write-Host ''
    Write-Host 'Release-APK gebaut und Signatur geprüft (apksigner verify: OK).'
    Write-Host "  Pfad:        $apk ($sizeMb MB)"
    Write-Host "  Version:     $versionName (Build $versionCode)"
    Write-Host "  Zertifikat:  SHA-256 $sha256"
    foreach ($line in $schemes) { Write-Host "  $line" }
} finally {
    $env:PATH = $previousPath
    $env:JAVA_HOME = $previousJavaHome
}
