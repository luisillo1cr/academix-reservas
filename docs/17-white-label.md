# White-label y ajustes de academia

Academix Reservas permite configurar la identidad visual y datos públicos de una academia sin modificar código.

## Configuración local de instancia

Editar:

```text
js/config/runtime-config.js
```

Este archivo define valores por defecto para:

- Nombre de academia.
- Nombre del sistema.
- Logo.
- Tema claro/oscuro.
- Colores principales.
- WhatsApp y SINPE.
- Firebase project de la instancia.

## Configuración editable desde admin

El panel administrativo incluye:

```text
pages/admin/admin-branding.html
```

La configuración se guarda en Firestore:

```text
app_settings/main
```

Y el logo se puede subir a Storage:

```text
branding/logo-*.png
```

## Reglas recomendadas

El documento `app_settings/main` debería poder leerse públicamente para que el login muestre logo/colores antes de iniciar sesión. La escritura debe limitarse a administradores.

Ejemplo conceptual para Firestore:

```js
match /app_settings/{docId} {
  allow read: if true;
  allow write: if isAdmin();
}
```

Ejemplo conceptual para Storage:

```js
match /branding/{allPaths=**} {
  allow read: if true;
  allow write: if isAdmin()
               && request.resource.size < 3 * 1024 * 1024
               && request.resource.contentType.matches('image/.*');
}
```

Estas reglas deben integrarse con las reglas reales del proyecto Firebase de cada academia.


## Tema visual consolidado

La versión limpia usa `css/base/academix-theme.css` como única capa final de tema. Los antiguos parches `academix-polish-v6` a `v10` fueron consolidados para evitar conflictos de cascada.
