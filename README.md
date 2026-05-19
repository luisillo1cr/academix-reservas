# Academix Reservas

Base comercial white-label para sistemas de reservas, pagos, asistencia y gestión administrativa de academias.

Esta versión fue preparada como base reutilizable para el repositorio privado `academix-reservas`.

## Objetivo

Mantener un solo código base controlado por Moonforge Digital y desplegar una instancia por academia cuando sea necesario:

```text
Un repo privado maestro
Un Cloudflare Pages por academia
Un Firebase project por academia
Configuración visual y de pagos por academia
```

## Configuración principal

Antes de desplegar una nueva instancia, editar:

```text
js/config/runtime-config.js
```

Ahí se configuran:

- Nombre de academia.
- Nombre del sistema.
- Logo por defecto.
- Colores base.
- Número WhatsApp para comprobantes.
- Datos SINPE/pagos.
- Correos administrativos iniciales.
- Configuración Firebase de la instancia.

## Panel de personalización

El sistema incluye una página administrativa nueva:

```text
pages/admin/admin-branding.html
```

Desde el menú **Más → Ajustes de academia**, el admin puede modificar:

- Logo.
- Nombre de academia.
- Nombre del sistema.
- Tema claro/oscuro.
- Color principal.
- Color acento.
- Color de botón principal.
- WhatsApp de pagos.
- SINPE.
- Titular, banco e instrucciones de pago.

Los datos se guardan en Firestore en:

```text
app_settings/main
```

## Firebase

Esta base está preparada para una instancia por academia. Para la demo o un cliente nuevo, crear un Firebase project nuevo y reemplazar los valores en:

```text
js/config/runtime-config.js
```

No usar la base de datos real de otra academia para demos o clientes.

## Deploy recomendado

1. Crear repo privado `academix-reservas`.
2. Subir este pack limpio.
3. Crear Firebase project para la demo.
4. Editar `js/config/runtime-config.js`.
5. Crear Cloudflare Pages conectado al repo.
6. Validar login, registro, pagos, reservas y ajustes de academia.

## Archivos excluidos del pack

Este ZIP se entrega sin:

- `.git/`
- `node_modules/`

Eso evita subir historial viejo o dependencias pesadas al nuevo repo.

## Reglas mínimas sugeridas

Para que el branding cargue antes del login, `app_settings/main` debería tener lectura pública y escritura solo para administradores. El logo en Storage debería tener lectura pública y escritura limitada a administradores. Ver `docs/17-white-label.md`.
