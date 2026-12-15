<#
.SYNOPSIS
  Extrae los datos de "ALTAS Y BAJAS.xlsx" y regenera data/datos.json, data/datos.js y la copia en descargas/.

.DESCRIPTION
  Lee el libro .xlsx directamente como paquete ZIP + XML (no necesita Excel instalado y
  tolera que el archivo este abierto en Excel). Busca la fila de encabezados, identifica
  las columnas por su nombre y conserva nombres, tipos y comentarios tal como estan en
  la fuente. Genera:

    data/datos.json                    Datos completos en JSON (UTF-8)
    data/datos.js                      Mismos datos como window.DATOS_ALTAS_BAJAS
    descargas/altas-y-bajas.xlsx       Copia del Excel fuente para descarga

  Las cifras y validaciones se recalculan en cada ejecucion. El script es ASCII puro
  para funcionar igual en Windows PowerShell 5.1 y PowerShell 7.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File tools\extract-data.ps1

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File tools\extract-data.ps1 -XlsxPath "C:\ruta\otro.xlsx" -RepoDir "C:\ruta\repo"
#>
[CmdletBinding()]
param(
  [string]$XlsxPath = "C:\Users\Usuario\Documents\ALTAS Y BAJAS.xlsx",
  [string]$RepoDir = "",
  [string]$NombreDescarga = "altas-y-bajas.xlsx"
)

$ErrorActionPreference = 'Stop'

if (-not $RepoDir) { $RepoDir = Split-Path -Parent $PSScriptRoot }
$RepoDir = (Resolve-Path -LiteralPath $RepoDir).Path
if (-not (Test-Path -LiteralPath $XlsxPath)) { throw "No se encontro el archivo Excel: $XlsxPath" }
$XlsxPath = (Resolve-Path -LiteralPath $XlsxPath).Path

Add-Type -AssemblyName System.IO.Compression.FileSystem | Out-Null

# --- Utilidades XML / ZIP ----------------------------------------------------
function Read-ZipText {
  param([System.IO.Compression.ZipArchive]$Zip, [string]$Name)
  $entry = $Zip.GetEntry($Name)
  if (-not $entry) { return $null }
  $reader = New-Object System.IO.StreamReader($entry.Open(), [System.Text.Encoding]::UTF8, $true)
  try { return $reader.ReadToEnd() } finally { $reader.Close() }
}

function ConvertTo-Ascii {
  param([string]$Text)
  if ($null -eq $Text) { return "" }
  $norm = $Text.Normalize([System.Text.NormalizationForm]::FormD)
  $sb = New-Object System.Text.StringBuilder
  foreach ($ch in $norm.ToCharArray()) {
    if ([System.Globalization.CharUnicodeInfo]::GetUnicodeCategory($ch) -ne [System.Globalization.UnicodeCategory]::NonSpacingMark) {
      [void]$sb.Append($ch)
    }
  }
  return $sb.ToString()
}

function Get-Norm {
  param([string]$Text)
  $s = (ConvertTo-Ascii $Text).ToUpperInvariant()
  return (($s -replace '[^A-Z0-9]+', ' ') -replace '\s+', ' ').Trim()
}

function Convert-ColToNum {
  param([string]$Col)
  $n = 0
  foreach ($ch in $Col.ToUpperInvariant().ToCharArray()) {
    if ($ch -ge [char]'A' -and $ch -le [char]'Z') { $n = $n * 26 + ([int]$ch - 64) }
  }
  return $n
}

function Convert-NumToCol {
  param([int]$Num)
  $s = ""
  while ($Num -gt 0) {
    $rem = ($Num - 1) % 26
    $s = [string][char](65 + $rem) + $s
    $Num = [int][math]::Floor(($Num - 1) / 26)
  }
  return $s
}

function ConvertTo-Int {
  param([string]$Text, [string]$Field, [int]$RowNumber)
  $t = ""
  if ($null -ne $Text) { $t = $Text.Trim() }
  if ($t -eq "") { throw "La celda de '$Field' en la fila $RowNumber esta vacia." }
  $n = 0
  if (-not [int]::TryParse($t, [System.Globalization.NumberStyles]::Integer, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$n)) {
    # Tolerar decimales como "12.0" o "12,0" provenientes de Excel
    $d = 0.0
    if ([double]::TryParse(($t -replace ',', '.'), [System.Globalization.NumberStyles]::Float, [System.Globalization.CultureInfo]::InvariantCulture, [ref]$d)) {
      $n = [int][math]::Round($d)
    } else {
      throw "Valor no numerico '$t' en '$Field' (fila $RowNumber)."
    }
  }
  return $n
}

function ConvertTo-JsonText {
  param($Object)
  $json = $Object | ConvertTo-Json -Depth 8
  # ConvertTo-Json de PowerShell 5.1 escapa caracteres no ASCII como \uXXXX; los dejamos legibles.
  $escaped = [regex]::Replace($json, '\\u([0-9a-fA-F]{4})', {
      param($m)
      return [string][char][Convert]::ToInt32($m.Groups[1].Value, 16)
  })
  return $escaped
}

function Write-Utf8NoBom {
  param([string]$Path, [string]$Text)
  [System.IO.File]::WriteAllText($Path, $Text, (New-Object System.Text.UTF8Encoding($false)))
}

# --- Copia temporal (tolera el archivo abierto en Excel) ----------------------
$tmpDir = Join-Path ([System.IO.Path]::GetTempPath()) ("altas-bajas-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmpDir -Force | Out-Null
$tmpXlsx = Join-Path $tmpDir "libro.xlsx"
$zip = $null
try {
  $in = [System.IO.File]::Open($XlsxPath, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
  try {
    $out = [System.IO.File]::Create($tmpXlsx)
    try { $in.CopyTo($out) } finally { $out.Close() }
  } finally { $in.Close() }

  $sha = (Get-FileHash -LiteralPath $tmpXlsx -Algorithm SHA256).Hash.ToLowerInvariant()
  $zip = [System.IO.Compression.ZipFile]::OpenRead($tmpXlsx)

  # --- Cadenas compartidas ----------------------------------------------------
  $shared = New-Object System.Collections.Generic.List[string]
  $ssText = Read-ZipText $zip "xl/sharedStrings.xml"
  if ($ssText) {
    $ssDoc = New-Object System.Xml.XmlDocument
    $ssDoc.XmlResolver = $null
    $ssDoc.LoadXml($ssText)
    foreach ($si in $ssDoc.GetElementsByTagName("si")) { $shared.Add($si.InnerText) }
  }

  # --- Libro: primera hoja y sus relaciones -------------------------------------
  $wbText = Read-ZipText $zip "xl/workbook.xml"
  if (-not $wbText) { throw "El archivo no parece ser un libro .xlsx valido (falta xl/workbook.xml)." }
  $wbDoc = New-Object System.Xml.XmlDocument
  $wbDoc.XmlResolver = $null
  $wbDoc.LoadXml($wbText)
  $sheetNode = $wbDoc.GetElementsByTagName("sheet") | Select-Object -First 1
  if (-not $sheetNode) { throw "El libro no contiene hojas." }
  $sheetName = $sheetNode.GetAttribute("name")
  $relId = $sheetNode.GetAttribute("id", "http://schemas.openxmlformats.org/officeDocument/2006/relationships")

  $sheetPath = $null
  $relsText = Read-ZipText $zip "xl/_rels/workbook.xml.rels"
  if ($relsText) {
    $relsDoc = New-Object System.Xml.XmlDocument
    $relsDoc.XmlResolver = $null
    $relsDoc.LoadXml($relsText)
    foreach ($rel in $relsDoc.GetElementsByTagName("Relationship")) {
      if ($rel.GetAttribute("Id") -eq $relId) {
        $target = $rel.GetAttribute("Target")
        if ($target.StartsWith("/")) { $sheetPath = $target.TrimStart("/") }
        else { $sheetPath = "xl/" + ($target -replace '^\./', '') }
      }
    }
  }
  if (-not $sheetPath) { $sheetPath = "xl/worksheets/sheet1.xml" }
  $sheetText = Read-ZipText $zip $sheetPath
  if (-not $sheetText) { throw "No se encontro la hoja '$sheetName' dentro del archivo ($sheetPath)." }

  $shDoc = New-Object System.Xml.XmlDocument
  $shDoc.XmlResolver = $null
  $shDoc.LoadXml($sheetText)

  # --- Celdas por fila ----------------------------------------------------------
  $grid = @{}
  foreach ($row in $shDoc.GetElementsByTagName("row")) {
    $rowNum = 0
    if (-not [int]::TryParse($row.GetAttribute("r"), [ref]$rowNum)) { continue }
    $cells = @{}
    foreach ($c in $row.ChildNodes) {
      if ($c.LocalName -ne "c") { continue }
      $ref = $c.GetAttribute("r")
      if (-not $ref) { continue }
      $col = ($ref -replace '\d', '')
      $type = $c.GetAttribute("t")
      $vNode = $null
      foreach ($child in $c.ChildNodes) { if ($child.LocalName -eq "v") { $vNode = $child } }
      $val = ""
      if ($type -eq "s") {
        $idx = 0
        if ($vNode -and [int]::TryParse($vNode.InnerText, [ref]$idx) -and $idx -ge 0 -and $idx -lt $shared.Count) { $val = $shared[$idx] }
      } elseif ($type -eq "inlineStr") {
        $val = $c.InnerText
      } elseif ($vNode) {
        $val = $vNode.InnerText
      }
      $cells[$col] = $val
    }
    $grid[$rowNum] = $cells
  }

  # --- Localizar encabezados y mapear columnas ----------------------------------
  $headerRow = 0
  $colMap = @{}
  $rowNums = @($grid.Keys | Sort-Object)
  foreach ($r in $rowNums) {
    $cells = $grid[$r]
    $hasProject = $false
    foreach ($col in $cells.Keys) { if ((Get-Norm $cells[$col]) -eq "PROYECTO") { $hasProject = $true } }
    if (-not $hasProject) { continue }

    $map = @{}
    foreach ($col in $cells.Keys) {
      $h = Get-Norm $cells[$col]
      if ($h -eq "") { continue }
      if ($h -eq "PROYECTO" -and -not $map.ContainsKey("proyecto")) { $map["proyecto"] = $col }
      elseif ($h -match "INICIALES" -and -not $map.ContainsKey("iniciales")) { $map["iniciales"] = $col }
      elseif ($h -match "\bALTAS\b" -and -not $map.ContainsKey("altas")) { $map["altas"] = $col }
      elseif ($h -match "\bBAJAS\b" -and -not $map.ContainsKey("bajas")) { $map["bajas"] = $col }
      elseif ($h -match "DIFERENCIA" -and $h -match "NETA" -and -not $map.ContainsKey("neta")) { $map["neta"] = $col }
      elseif ($h -match "FECHA" -and -not $map.ContainsKey("aLaFecha")) { $map["aLaFecha"] = $col }
      elseif ($h -match "TIPO" -and -not $map.ContainsKey("tipo")) { $map["tipo"] = $col }
      elseif ($h -match "COMENTARIO" -and -not $map.ContainsKey("comentario")) { $map["comentario"] = $col }
    }
    $faltan = @("proyecto", "iniciales", "altas", "bajas", "neta", "aLaFecha", "tipo", "comentario") | Where-Object { -not $map.ContainsKey($_) }
    if ($faltan.Count -gt 0) { throw "La fila $r parece de encabezados pero faltan columnas: $($faltan -join ', ')." }
    $headerRow = $r
    $colMap = $map
    break
  }
  if ($headerRow -eq 0) { throw "No se encontro la fila de encabezados (columna PROYECTO) en la hoja '$sheetName'." }

  # --- Filas de datos -------------------------------------------------------------
  $proyectos = New-Object System.Collections.Generic.List[object]
  $incidencias = New-Object System.Collections.Generic.List[string]
  $dataRows = @($rowNums | Where-Object { $_ -gt $headerRow })
  $lastRow = $headerRow
  $id = 0

  foreach ($r in $dataRows) {
    $cells = $grid[$r]
    $nombre = ""
    if ($cells.ContainsKey($colMap["proyecto"])) { $nombre = ([string]$cells[$colMap["proyecto"]]).Trim() }
    if ($nombre -eq "") { continue }

    $get = { param($key) $col = $colMap[$key]; if ($cells.ContainsKey($col)) { return [string]$cells[$col] } else { return "" } }
    $iniciales = ConvertTo-Int (& $get "iniciales") "Plazas iniciales" $r
    $altas = ConvertTo-Int (& $get "altas") "Total altas" $r
    $bajas = ConvertTo-Int (& $get "bajas") "Total bajas" $r
    $neta = ConvertTo-Int (& $get "neta") "Diferencia neta" $r
    $aLaFecha = ConvertTo-Int (& $get "aLaFecha") "Plazas a la fecha" $r
    $tipo = ([string](& $get "tipo")).Trim() -replace '\s+', ' '
    $comentario = (([string](& $get "comentario")).Trim()) -replace '\s+', ' '

    if ($neta -gt 0) { $tipoClave = "incremento" }
    elseif ($neta -lt 0) { $tipoClave = "disminucion" }
    else { $tipoClave = "sin-cambio" }

    if (($altas - $bajas) -ne $neta) { $incidencias.Add("Fila ${r} ($nombre): Total altas - Total bajas ($($altas - $bajas)) no coincide con la Diferencia neta ($neta).") }
    if (($iniciales + $neta) -ne $aLaFecha) { $incidencias.Add("Fila ${r} ($nombre): Plazas iniciales + Diferencia neta ($($iniciales + $neta)) no coincide con las Plazas a la fecha ($aLaFecha).") }
    $tipoNorm = Get-Norm $tipo
    if ($neta -gt 0 -and $tipoNorm -notmatch "INCREMENTO") { $incidencias.Add("Fila ${r} ($nombre): la diferencia neta es positiva pero el tipo dice '$tipo'.") }
    if ($neta -lt 0 -and $tipoNorm -notmatch "DISMINUCION") { $incidencias.Add("Fila ${r} ($nombre): la diferencia neta es negativa pero el tipo dice '$tipo'.") }
    if ($neta -eq 0 -and $tipoNorm -ne "") { $incidencias.Add("Fila ${r} ($nombre): sin diferencia neta pero el tipo dice '$tipo'.") }

    $id++
    $lastRow = $r
    $proyectos.Add([ordered]@{
        id         = $id
        fila       = $r
        nombre     = $nombre
        iniciales  = $iniciales
        altas      = $altas
        bajas      = $bajas
        neta       = $neta
        aLaFecha   = $aLaFecha
        tipo       = $tipo
        tipoClave  = $tipoClave
        comentario = $comentario
      })
  }

  if ($proyectos.Count -eq 0) { throw "No se encontraron filas de proyectos debajo de los encabezados." }

  # --- Resumen y validaciones ------------------------------------------------------
  $sumInit = 0; $sumAltas = 0; $sumBajas = 0; $sumNeta = 0; $sumFecha = 0
  $nIncr = 0; $nDecr = 0; $nSame = 0; $nConAltas = 0; $nConBajas = 0; $nConCom = 0; $nSinCom = 0
  foreach ($p in $proyectos) {
    $sumInit += $p.iniciales; $sumAltas += $p.altas; $sumBajas += $p.bajas; $sumNeta += $p.neta; $sumFecha += $p.aLaFecha
    if ($p.tipoClave -eq "incremento") { $nIncr++ } elseif ($p.tipoClave -eq "disminucion") { $nDecr++ } else { $nSame++ }
    if ($p.altas -gt 0) { $nConAltas++ }
    if ($p.bajas -gt 0) { $nConBajas++ }
    if ($p.comentario -ne "") { $nConCom++ } else { $nSinCom++ }
  }
  $pctNeto = 0.0
  if ($sumInit -ne 0) { $pctNeto = [math]::Round((100.0 * $sumNeta / $sumInit), 1) }

  $firstCol = (Convert-NumToCol ([int]($colMap.Values | ForEach-Object { Convert-ColToNum $_ } | Measure-Object -Minimum).Minimum))
  $lastCol = (Convert-NumToCol ([int]($colMap.Values | ForEach-Object { Convert-ColToNum $_ } | Measure-Object -Maximum).Maximum))

  $modifiedIso = ""
  $coreText = Read-ZipText $zip "docProps/core.xml"
  if ($coreText) {
    $coreDoc = New-Object System.Xml.XmlDocument
    $coreDoc.XmlResolver = $null
    $coreDoc.LoadXml($coreText)
    foreach ($node in $coreDoc.DocumentElement.ChildNodes) {
      if ($node.LocalName -eq "modified" -and $node.InnerText) {
        try {
          $dt = [datetime]::Parse($node.InnerText, [System.Globalization.CultureInfo]::InvariantCulture, [System.Globalization.DateTimeStyles]::RoundtripKind)
          $modifiedIso = $dt.ToString("yyyy-MM-dd")
        } catch { $modifiedIso = $node.InnerText }
      }
    }
  }

  $fuenteNombre = [System.IO.Path]::GetFileName($XlsxPath)
  $datos = [ordered]@{
    meta = [ordered]@{
      titulo            = "Altas y bajas de plazas por proyecto"
      subtitulo         = "Comparativo entre plazas iniciales, altas, bajas y plazas vigentes"
      organizacion      = "Grupo Rolsa · CANAM Centroamérica"
      elaboradoPor      = "Jenny González — Grupo Rolsa · CANAM Centroamérica"
      fuente            = $fuenteNombre
      hoja              = $sheetName
      rango             = "$firstCol$headerRow`:$lastCol$lastRow"
      fuenteActualizada = $modifiedIso
      fuenteSha256      = $sha
      descarga          = "descargas/$NombreDescarga"
      generado          = ""
      columnas          = @(
        @{ clave = "nombre"; titulo = "Proyecto" },
        @{ clave = "iniciales"; titulo = "Plazas iniciales" },
        @{ clave = "altas"; titulo = "Total altas" },
        @{ clave = "bajas"; titulo = "Total bajas" },
        @{ clave = "neta"; titulo = "Diferencia neta" },
        @{ clave = "aLaFecha"; titulo = "Plazas a la fecha" },
        @{ clave = "tipo"; titulo = "Tipo de diferencia" },
        @{ clave = "comentario"; titulo = "Comentarios" }
      )
    }
    resumen = [ordered]@{
      proyectos                 = $proyectos.Count
      plazasIniciales           = $sumInit
      totalAltas                = $sumAltas
      totalBajas                = $sumBajas
      diferenciaNeta            = $sumNeta
      plazasAlaFecha            = $sumFecha
      porcentajeNeto            = $pctNeto
      proyectosIncremento       = $nIncr
      proyectosDisminucion      = $nDecr
      proyectosSinCambio        = $nSame
      proyectosConAltas         = $nConAltas
      proyectosConBajas         = $nConBajas
      proyectosConComentario    = $nConCom
      proyectosSinComentario    = $nSinCom
      filasCuadranNeto          = (@($incidencias | Where-Object { $_ -match "Total altas - Total bajas" }).Count -eq 0)
      filasCuadranSaldo         = (@($incidencias | Where-Object { $_ -match "Plazas iniciales \+ Diferencia" }).Count -eq 0)
      filasTipoCoherente        = (@($incidencias | Where-Object { $_ -match "el tipo dice" }).Count -eq 0)
    }
    incidencias = @($incidencias)
    proyectos   = @($proyectos | ForEach-Object { $_ })
  }

  $dataDir = Join-Path $RepoDir "data"
  $downloadDir = Join-Path $RepoDir "descargas"
  foreach ($d in @($dataDir, $downloadDir)) { if (-not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null } }

  # Sello de generacion: se conserva el anterior si los datos no cambiaron,
  # para que publicar.ps1 no cree commits sin cambios reales.
  $gen = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  $datos.meta.generado = $gen
  $datosPath = Join-Path $dataDir "datos.json"
  if (Test-Path -LiteralPath $datosPath) {
    try {
      $prev = [System.IO.File]::ReadAllText($datosPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json -ErrorAction Stop
      if ($prev -and $prev.meta -and $prev.meta.generado) {
        $newProbe = ConvertTo-JsonText ([ordered]@{ proyectos = @($datos.proyectos); resumen = $datos.resumen; incidencias = @($datos.incidencias); fuenteSha = $datos.meta.fuenteSha256; fuenteAct = $datos.meta.fuenteActualizada })
        $prevProbe = ConvertTo-JsonText ([ordered]@{ proyectos = @($prev.proyectos); resumen = $prev.resumen; incidencias = @($prev.incidencias); fuenteSha = $prev.meta.fuenteSha256; fuenteAct = $prev.meta.fuenteActualizada })
        if ($newProbe -eq $prevProbe) { $datos.meta.generado = [string]$prev.meta.generado }
      }
    } catch { $datos.meta.generado = $gen }
  }

  $json = ConvertTo-JsonText $datos
  Write-Utf8NoBom $datosPath ($json + "`n")
  $jsHeader = "/* Archivo generado automaticamente por tools/extract-data.ps1. No editar a mano. */`n"
  Write-Utf8NoBom (Join-Path $dataDir "datos.js") ($jsHeader + "window.DATOS_ALTAS_BAJAS = " + $json + ";`n")

  $downloadPath = Join-Path $downloadDir $NombreDescarga
  Copy-Item -LiteralPath $tmpXlsx -Destination $downloadPath -Force

  Write-Host "Fuente: $fuenteNombre (hoja $sheetName, rango ${firstCol}${headerRow}:${lastCol}${lastRow})"
  Write-Host ("Proyectos: {0} | Iniciales: {1} | Altas: {2} | Bajas: {3} | Neta: {4} | A la fecha: {5}" -f $proyectos.Count, $sumInit, $sumAltas, $sumBajas, $sumNeta, $sumFecha)
  if ($incidencias.Count -eq 0) { Write-Host "Validacion: todas las filas cuadran (altas - bajas = neta; iniciales + neta = a la fecha; tipo coherente)." }
  else { Write-Warning ("Incidencias detectadas: " + ($incidencias -join " | ")) }
  Write-Host "Generados: data\datos.json, data\datos.js, descargas\$NombreDescarga"
} finally {
  if ($zip) { $zip.Dispose() }
  if (Test-Path -LiteralPath $tmpDir) { Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue }
}
