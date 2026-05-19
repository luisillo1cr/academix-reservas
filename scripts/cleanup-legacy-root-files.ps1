# Limpieza de redirects raíz y archivos legacy que no deben quedar activos.
# Ejecutar desde la raíz del proyecto.

$files = @(
  "admin-asistencias.html",
  "admin-calendario.html",
  "admin-dashboard.html",
  "admin-events.html",
  "admin-mensualidades.html",
  "admin-metrics.html",
  "admin-reportes.html",
  "admin-roles.html",
  "admin-users.html",
  "admin-usuarios.html",
  "change-password.html",
  "client-dashboard.html",
  "client-pagos.html",
  "client-profile.html",
  "events.html",
  "marcar-asistencia.html",
  "register.html",
  "js/admin-asistencias.js",
  "js/admin-auth.js",
  "js/admin-users.js",
  "js/events.js",
  "js/marcar-asistencia.js",
  "js/scan-asistencia.js"
)

foreach ($file in $files) {
  if (Test-Path $file) {
    Remove-Item $file -Force
    Write-Host "Eliminado: $file"
  }
}

$dirs = @(
  "tools",
  "tailwind-src"
)

foreach ($dir in $dirs) {
  if (Test-Path $dir) {
    Remove-Item $dir -Recurse -Force
    Write-Host "Eliminada carpeta: $dir"
  }
}

Write-Host "Limpieza completada."
