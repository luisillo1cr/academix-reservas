$ErrorActionPreference = "Stop"

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$rootDir = Resolve-Path (Join-Path $scriptDir "..")
$stylePath = Join-Path $rootDir "css\style.css"
$importLine = "@import url('./pages/admin-polish-fixes.css');"

if (!(Test-Path $stylePath)) {
  throw "No se encontró css/style.css. Ejecuta este script desde el proyecto correcto."
}

$content = Get-Content $stylePath -Raw

if ($content -notmatch [regex]::Escape($importLine)) {
  Add-Content -Path $stylePath -Value "`r`n/* Ajustes visuales finales para admin: membresías y calendario. */`r`n$importLine`r`n"
  Write-Host "Import agregado en css/style.css" -ForegroundColor Green
} else {
  Write-Host "El import ya existe en css/style.css" -ForegroundColor Yellow
}
