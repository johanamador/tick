# tick

[English](README.md)

Un espacio personal para organizar películas, series, libros, cómics, juegos, tareas y notas Markdown. Usa Next.js y Supabase. Cada instalación tiene su propia cuenta y base de datos.

## Funciones

- Búsqueda de títulos y entrada manual.
- Etiquetas, filtros, ordenación y archivo de completados.
- Vista de pendientes o atajos por categoría con imágenes de fondo.
- Listas de tareas con iconos Lucide y cuatro niveles de prioridad.
- Bloc con pestañas, listas, casillas, descarga Markdown y vista maximizada.
- Perfil editable con foto opcional.
- Lista de deseos con categorías, rangos de precios, enlaces de compra y fotos cuadradas.
- Interfaz en español e inglés y temas claro y oscuro.
- Demo pública en `/demo`, con datos de ejemplo en inglés. Los cambios de la demo se guardan solo en el navegador.

## Instalación local

Necesitas Node.js 24 y un proyecto de Supabase.

```sh
npm ci
cp .env.example .env.local
```

En PowerShell puedes usar `Copy-Item .env.example .env.local`.

1. Aplica los archivos SQL de `supabase/migrations/` en orden de nombre, desde el editor SQL de Supabase o su CLI.
2. Completa en `.env.local` la URL del proyecto, la clave pública y la clave secreta.
3. Desactiva el registro público en Supabase Auth y conserva habilitado el acceso por email y contraseña.
4. Crea tu cuenta:

```sh
npm run admin
```

El comando solicita usuario, email y contraseña. La contraseña se escribe de forma oculta y se almacena en Supabase Auth. Los datos de configuración de la cuenta se guardan en tu `.env.local`. Si la cuenta ya existe, su contraseña se conserva.

```sh
npm run dev
```

Abre `http://127.0.0.1:3006`. Desde el perfil del sidebar puedes elegir tu nombre visible y una foto. No hay cuentas predeterminadas ni fotos personales incluidas.

## Catálogos

| Contenido          | Proveedor                         | Configuración                 |
| ------------------ | --------------------------------- | ----------------------------- |
| Películas y series | TMDB                              | `TMDB_READ_TOKEN`             |
| Libros             | Open Library                      | Ninguna                       |
| Cómics             | Open Library; Comic Vine opcional | `COMIC_VINE_API_KEY` opcional |
| Juegos             | Steam                             | Ninguna                       |

Las búsquedas se realizan en el servidor y usan caché. La entrada manual funciona sin claves de API. Los créditos están en Acerca de.

## Despliegue

Usa el preset Next.js de Vercel con Node.js 24 y tu propio proyecto Supabase. Configura:

```text
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ADMIN_USER_ID
ADMIN_USERNAME
ADMIN_LOGIN_EMAIL
TMDB_READ_TOKEN          # opcional
COMIC_VINE_API_KEY       # opcional
```

Copia desde `.env.local` los datos de la cuenta creados por `npm run admin`. La aplicación no utiliza `SUPABASE_SECRET_KEY`: solo hace falta durante la creación local de la cuenta. Añade la URL del despliegue a la configuración de URLs de Supabase Auth.

Las tablas usan RLS y el servidor verifica el identificador de la cuenta configurada. La instalación es personal; no ofrece registro público. Los archivos de entorno y de trabajo local están excluidos del repositorio.

Para uso personal pequeño, Vercel Hobby y Supabase Free son adecuados. Hobby permite uso personal no comercial; Supabase Free incluye 500 MB de base de datos y 5 GB de transferencia, y puede pausar el proyecto tras una semana sin actividad. Puedes reactivarlo desde su dashboard. Consulta los límites actuales de [Vercel](https://vercel.com/docs/plans/hobby) y [Supabase](https://supabase.com/pricing). La disponibilidad continua no está garantizada en las capas gratuitas.

Al actualizar, aplica las migraciones nuevas sin recrear la base de datos.

## Aplicación de Windows

La aplicación de escritorio incluye la interfaz localmente con Tauri y utiliza WebView2 de Windows. Se conecta directamente a tu proyecto de Supabase. Para usarla no necesitas Vercel, una ventana del navegador, Node.js ni un servidor web local. La web conserva su compilación independiente con Next.js y comparte los componentes.

Para compilarla, instala los [requisitos de Tauri para Windows](https://v2.tauri.app/start/prerequisites/#windows): Rust con MSVC, las herramientas de C++ de Microsoft y un SDK de Windows. Node.js 24 solo se necesita para desarrollar.

```sh
npm ci
npm run desktop
```

Al abrirla por primera vez, introduce la URL y la **clave pública** de Supabase. Inicia sesión con el correo y la contraseña creados con `npm run admin`. Se utilizan las mismas migraciones y la misma cuenta que en la web. También puedes abrir la demo sin configurar una conexión.

Si ya tienes un archivo `.env.local` configurado:

```sh
npm run desktop:configure
npm run desktop
```

El comando importa la conexión, la correspondencia entre usuario y correo y las claves opcionales de los catálogos. No copia tu contraseña ni la clave secreta de Supabase. La configuración queda en `%APPDATA%\app.tick.desktop`. Windows cifra la sesión y las claves de los catálogos con DPAPI para tu cuenta. El instalador no incluye configuración personal.

Puedes cambiar la conexión y los tokens opcionales de TMDB/Comic Vine desde **Conexión**, en el login o en los ajustes del espacio. Los catálogos se consultan desde el proceso nativo. Las exportaciones de notas y datos utilizan el diálogo de guardado de Windows. Al cerrar, la aplicación intenta guardar las notas; si falla, conserva la ventana abierta con el borrador.

```sh
npm run desktop:typecheck
npm run desktop:build
```

El instalador aparece en `src-tauri/target/release/bundle/nsis/`. Se instala para el usuario actual y comprueba WebView2. Las compilaciones locales no están firmadas. Esta versión de escritorio está orientada a Windows; el almacenamiento seguro para macOS y Linux todavía no está implementado. Supabase y los catálogos requieren conexión a internet; no incluye sincronización sin conexión.

## Desarrollo

### Lista de deseos

Puedes probarla en `/demo`, donde los cambios se guardan en el navegador. Pulsa **N** para añadir un deseo. Escribe una categoría y pulsa **Enter** para añadirla. Puedes combinar varias o dejar el campo vacío. Arrastra las fichas para ordenarlas y abre una ficha para ver sus notas o editarla.

La lista tiene vistas de fotos, fichas y lista compacta. La vista, las columnas, el orden y los filtros de categoría se guardan en el navegador. El precio se ordena dentro de cada moneda, usando el mínimo disponible. Elige **Orden manual** para arrastrar fichas. Cada página carga hasta 24 deseos y la lista compacta carga las fotos al abrir una ficha.

Puedes pegar o arrastrar la foto de un deseo y el icono de un sitio de compra. Desde el modal de sitios puedes eliminar los que añadiste. Los enlaces de los productos siguen funcionando. En el espacio privado, aplica en orden las migraciones de wishlist de `supabase/migrations/` hasta `202611270005_wishlist_site_delete.sql`. Las fotos van al bucket privado como WebP de hasta 96 KiB y los iconos ocupan hasta 24 KiB.

```sh
npm run typecheck
npm test
npm run build
```

Las traducciones están en `lib/translations.ts` y las notas de ejemplo en `content/demo/`. La demo no utiliza datos de cuentas privadas.

## Licencia

[MIT](LICENSE). Las fuentes y los iconos conservan sus licencias en `public/fonts/LICENSE.txt` y `THIRD_PARTY_NOTICES.md`. Las imágenes y los metadatos de los catálogos pertenecen a sus respectivos propietarios.
