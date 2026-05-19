# Seed inicial Academix Demo

Este seed crea una base limpia para probar el sistema sin copiar datos reales de una academia existente.

## Crea

- `app_settings/main` con branding y datos de pago demo.
- Usuarios demo en Firebase Auth y Firestore:
  - `admin@academix.test`
  - `profesor@academix.test`
  - `estudiante@academix.test`
- Horarios base en `classSchedule`.
- Un pago demo pendiente en `payments`.
- Índices de cédula demo en `cedula_index`.
- Un registro en `audit_logs`.

## Antes de ejecutar

1. Crea un proyecto Firebase nuevo para la demo.
2. Activa Authentication con Email/Password.
3. Crea Firestore Database.
4. Crea Storage.
5. Descarga un Service Account JSON desde Firebase/Google Cloud.
6. Guarda ese JSON fuera del repo. No lo subas a GitHub.

## Instalar dependencia de seed

```bash
npm install --save-dev firebase-admin
```

## Ejecutar en Windows CMD

```bat
set GOOGLE_APPLICATION_CREDENTIALS=C:\ruta\segura\academix-service-account.json
set FIREBASE_PROJECT_ID=academix-reservas-demo
npm run seed:demo
```

## Ejecutar en PowerShell

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS="C:\ruta\segura\academix-service-account.json"
$env:FIREBASE_PROJECT_ID="academix-reservas-demo"
npm run seed:demo
```

## Contraseña demo

Por defecto:

```text
AcademixDemo2026!
```

Para cambiarla antes de ejecutar:

```bat
set DEMO_PASSWORD=OtraPasswordSegura2026!
```

## Importante

Este seed es idempotente: si lo ejecutas de nuevo, actualiza los mismos usuarios/documentos demo en vez de duplicarlos.


## Nota sobre configuración existente

Por defecto, el seed no sobrescribe `app_settings/main` si ya existe. Esto evita perder colores, sedes, membresías o datos de pago configurados desde el panel. Para regenerar esos ajustes intencionalmente, ejecuta:

```bash
npm run seed:demo -- --force-settings
```
