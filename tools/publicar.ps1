<#
.SYNOPSIS
  Regenera los datos del tablero de Altas y Bajas desde el Excel y publica los cambios en GitHub Pages.

.DESCRIPTION
  1. Ejecuta tools\extract-data.ps1 sobre el Excel fuente (tolera el archivo abierto en Excel).
  2. Si hay cambios en data/, descargas/ o el sitio, crea un commit.
  3. Empuja a origin/main por SSH; GitHub Pages se reconstruye automaticamente.

  Devuelve codigo 0 si todo salio bien (aunque no hubiera cambios) y 1 si hubo error.
  El registro queda en logs\publicar.log.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File tools\publicar.ps1

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File tools\publicar.ps1 -SinPush

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File tools\publicar.ps1 -XlsxPath "C:\ruta\otro.xlsx"
#>
[CmdletBinding()]
param(
  [string]$XlsxPath = "C:\Users\Usuario\Documents\ALTAS Y BAJAS.xlsx",
  [string]$RepoDir = "",
  [string]$Mensaje = "",
  [switch]$SinPush
)

# 'Continue': git escribe avisos de progreso por stderr y en Windows PowerShell 5.1
# con 'Stop' eso se convierte en error terminante aunque el comando haya funcionado.
# Validamos explicitamente $LASTEXITCODE despues de cada comando nativo.
$ErrorActionPreference = 'Continue'
if (-not $RepoDir) { $RepoDir = Split-Path -Parent $PSScriptRoot }
$RepoDir = (Resolve-Path -LiteralPath $RepoDir).Path

# Asegurar Git en el PATH (sesiones nuevas o Programador de tareas)
$gitDirs = @(
  "$env:ProgramFiles\Git\cmd",
  "${env:ProgramFiles(x86)}\Git\cmd",
  "$env:LOCALAPPDATA\Programs\Git\cmd"
) | Where-Object { $_ -and (Test-Path -LiteralPath (Join-Path $_ 'git.exe')) }
foreach ($d in $gitDirs) {
  if (($env:Path -split ';') -notcontains $d) { $env:Path = "$d;$env:Path" }
}
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Write-Host "ERROR: No se encontro Git en el PATH."; exit 1 }

$logDir = Join-Path $RepoDir 'logs'
if (-not (Test-Path -LiteralPath $logDir)) { New-Item -ItemType Directory -Path $logDir -Force | Out-Null }
$logFile = Join-Path $logDir 'publicar.log'
if ((Test-Path -LiteralPath $logFile) -and ((Get-Item -LiteralPath $logFile).Length -gt 1048576)) {
  Move-Item -LiteralPath $logFile -Destination ($logFile + '.old') -Force
}
function Write-Log([string]$msg) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg
  Add-Content -LiteralPath $logFile -Value $line -Encoding UTF8
  Write-Host $line
}

try {
  Write-Log "Inicio de publicacion. Excel: $XlsxPath"
  if (-not (Test-Path -LiteralPath $XlsxPath)) { throw "No se encontro el archivo Excel: $XlsxPath" }
  $extract = Join-Path $PSScriptRoot 'extract-data.ps1'
  $extractOut = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $extract -XlsxPath $XlsxPath -RepoDir $RepoDir 2>&1
  foreach ($l in $extractOut) { Write-Log ("  " + [string]$l) }
  if ($LASTEXITCODE -ne 0) { throw "La extraccion de datos fallo (codigo $LASTEXITCODE)." }

  $status = & git -C $RepoDir status --porcelain 2>&1
  if ($LASTEXITCODE -ne 0) { throw "git status fallo: $($status -join ' ')" }
  $statusLines = @($status | Where-Object { $_ -and ([string]$_).Trim() -ne '' })

  if ($statusLines.Count -gt 0) {
    Write-Log ("Cambios detectados:`n" + ($statusLines -join "`n"))
    & git -C $RepoDir add -A 2>&1 | ForEach-Object { Write-Log ("  " + [string]$_) }
    if ($LASTEXITCODE -ne 0) { throw "git add fallo." }
    if (-not $Mensaje) {
      $datosPath = Join-Path $RepoDir 'data\datos.json'
      $datos = [System.IO.File]::ReadAllText($datosPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json -ErrorAction Stop
      $Mensaje = "Actualizar datos de altas y bajas (fuente {0}, {1})" -f $datos.meta.fuenteActualizada, ([string]$datos.meta.fuenteSha256).Substring(0, 8)
    }
    & git -C $RepoDir commit -m $Mensaje 2>&1 | ForEach-Object { Write-Log ("  " + [string]$_) }
    if ($LASTEXITCODE -ne 0) { throw "git commit fallo. Revisa la identidad de Git (user.name / user.email)." }
    Write-Log "Commit creado: $Mensaje"
  } else {
    Write-Log "Sin cambios en datos ni en el sitio."
  }

  if ($SinPush) { Write-Log "Modo -SinPush: no se empuja a GitHub."; exit 0 }

  $branch = (& git -C $RepoDir rev-parse --abbrev-ref HEAD 2>$null | Select-Object -First 1)
  if (-not $branch) { $branch = 'main' }
  $branch = ([string]$branch).Trim()

  $pushOut = & git -C $RepoDir push origin $branch 2>&1
  foreach ($l in $pushOut) { Write-Log ("  " + [string]$l) }
  if ($LASTEXITCODE -ne 0) { throw "git push fallo. Revisa la llave SSH o posibles cambios remotos." }
  Write-Log "Publicado en origin/$branch. GitHub Pages se reconstruira automaticamente en unos instantes."
  exit 0
} catch {
  Write-Log ("ERROR: " + $_.Exception.Message)
  exit 1
}
