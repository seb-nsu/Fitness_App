# Startet das FITCORE-Studio mit einem Doppelklick (über "Studio starten.cmd").
# - findet pnpm auch ohne PATH-Eintrag (corepack-Shims)
# - beendet ein noch laufendes Studio auf Port 5180
# - baut und startet das Studio und öffnet es in Edge, sobald es antwortet
# Mit -Verknuepfung wird zusätzlich eine Verknüpfung "FITCORE Studio" auf dem Desktop angelegt.
param([switch]$Verknuepfung)

$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
Set-Location $repo
$port = 5180
$url = "http://localhost:$port/"

if ($Verknuepfung) {
    $desktop = [Environment]::GetFolderPath('Desktop')
    $link = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $desktop 'FITCORE Studio.lnk'))
    $link.TargetPath = Join-Path $repo 'Studio starten.cmd'
    $link.WorkingDirectory = $repo
    $link.IconLocation = "$env:SystemRoot\System32\shell32.dll,137"
    $link.Save()
    Write-Host "Verknüpfung 'FITCORE Studio' auf dem Desktop angelegt."
    return
}

$shims = Join-Path $env:USERPROFILE '.corepack-shims'
if (Test-Path $shims) { $env:PATH = "$shims;$env:PATH" }
if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
    Write-Host "pnpm wurde nicht gefunden. Erwartet in $shims oder auf dem PATH." -ForegroundColor Red
    Read-Host 'Enter zum Schließen'
    exit 1
}

# Altes Studio beenden, sonst ist der Port belegt.
$old = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique
foreach ($procId in $old) {
    Write-Host "Beende laufendes Studio (Prozess $procId)."
    Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
}
if ($old) { Start-Sleep -Seconds 1 }

# Edge öffnen, sobald der Server antwortet (im Hintergrund, höchstens 3 Minuten warten).
Start-Job -ArgumentList $url -ScriptBlock {
    param($u)
    for ($i = 0; $i -lt 180; $i++) {
        try {
            Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 2 | Out-Null
            Start-Process 'msedge.exe' $u
            return
        } catch { Start-Sleep -Seconds 1 }
    }
} | Out-Null

Write-Host "FITCORE-Studio wird gebaut und gestartet. Dieses Fenster offen lassen; schließen beendet das Studio."
pnpm studio
