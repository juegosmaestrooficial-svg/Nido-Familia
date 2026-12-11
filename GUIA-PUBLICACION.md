# Publicar Nido en Firebase (igual que la Guía de Santoña)

Nido es una app web instalable (PWA): se abre en `https://nido-familia-app.web.app` y desde ahí se instala en Android e iPhone.
Funciona con el **plan gratuito de Firebase (Spark)**, sin tarjeta:

| Pieza | Cómo funciona |
|---|---|
| Web | GitHub Actions la publica sola en Firebase Hosting cada vez que se sube un cambio a `main` (`.github/workflows/publicar-web.yml`). |
| Datos | Firestore. Cada familia solo ve lo suyo (`firestore.rules`). |
| Cuentas | Firebase Authentication: anónima al entrar, y Google para no perderla al cambiar de móvil. |
| Avisos | Web Push con la librería `web-push`. Las claves VAPID se crean solas y se guardan en Firestore (`secreto/vapid`; la pública en `info/vapid`). GitHub Actions ejecuta `scripts/avisos.mjs` **cada 5 minutos** (`.github/workflows/avisos.yml`). |
| Acceso de GitHub a Firebase | Workload Identity Federation: sin claves ni contraseñas guardadas en GitHub. |

**Por qué los avisos son siempre 30 minutos antes:** GitHub no garantiza la hora exacta de sus tareas programadas
(a veces llegan 5–20 minutos tarde). Con 30 minutos de margen, el aviso llega siempre antes de que empiece la actividad.
«Repetir en 5 min» vuelve a avisar en la siguiente ronda, normalmente entre 5 y 10 minutos después.

---

## Paso 1 · Crear el proyecto de Firebase

1. Entra en https://console.firebase.google.com (inicia sesión tú) → **Crear un proyecto**.
2. Nombre: `Nido-Familia`. ID del proyecto: **`nido-familia-app`** (`nido-familia` ya estaba cogido). Si sale otro (por ejemplo `nido-familia-1a2b3`), apúntalo: hay que cambiarlo en `.firebaserc`, `src/config.js`, `scripts/avisos.mjs` y los dos workflows.
3. Google Analytics: **desactivado**. Crear.
4. El proyecto se queda en el plan **Spark (gratis)**. No hace falta tarjeta.

## Paso 2 · Base de datos

1. Menú izquierdo → **Firestore Database** → *Crear base de datos*.
2. Ubicación: **europe-southwest1 (Madrid)**. Modo: **producción**. Crear.

## Paso 3 · Inicio de sesión

1. **Authentication** → *Comenzar* → pestaña *Método de acceso*.
2. Activa **Anónimo** → Guardar.
3. Activa **Google** → elige tu correo de asistencia → Guardar.

## Paso 4 · Registrar la app web

1. Rueda dentada → **Configuración del proyecto** → *Tus apps* → icono **`</>`** (Web).
2. Apodo: `Nido`. Marca **«Configurar también Firebase Hosting»**. Registrar.
3. Copia los valores de `firebaseConfig` (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId) en `src/config.js`.
   No son secretos: viajan en cualquier web de Firebase. Lo que protege los datos son las reglas.
4. Los pasos que te muestra después (instalar firebase-tools, `firebase deploy`…) **sáltalos**: lo hace GitHub.

## Paso 5 · Repositorio de GitHub

1. En https://github.com/new crea el repositorio **`Nido-Familia`** en la cuenta `juegosmaestrooficial-svg`, **vacío** (sin README, sin .gitignore, sin licencia).
2. **Público o privado:**
   - **Público (recomendado):** GitHub Actions no tiene límite de minutos, y los avisos pueden revisarse cada 5 minutos.
     El código se ve, pero no hay nada secreto en él: las claves privadas están en Firestore y el acceso a Firebase es por Workload Identity.
   - **Privado:** GitHub da 2.000 minutos al mes gratis. Revisar avisos cada 5 minutos gasta unos 9.000, así que habría que
     bajar a cada 15 minutos y solo de día (en `avisos.yml`: `cron: '*/15 5-21 * * *'`), y los avisos podrían llegar más justos.
3. Sube el contenido de esta carpeta a `main` (lo hace Claude si le das acceso al repositorio).

## Paso 6 · Permiso de GitHub para publicar (Workload Identity, en Cloud Shell)

1. Abre https://console.cloud.google.com/?cloudshell=true con tu cuenta y espera a que se abra la terminal de abajo.
2. Pega este bloque entero y pulsa Intro. Si el ID del proyecto no es `nido-familia`, cámbialo en la primera línea.
   Si el repositorio no se llama exactamente `Nido-Familia`, cámbialo en la segunda (mayúsculas incluidas).

```bash
PROYECTO=nido-familia-app
REPO=juegosmaestrooficial-svg/Nido-Familia
gcloud config set project $PROYECTO
NUMERO=$(gcloud projects describe $PROYECTO --format='value(projectNumber)')
gcloud services enable iamcredentials.googleapis.com sts.googleapis.com cloudresourcemanager.googleapis.com \
  firebase.googleapis.com firebasehosting.googleapis.com firestore.googleapis.com firebaserules.googleapis.com serviceusage.googleapis.com
gcloud iam service-accounts create github-nido --display-name="GitHub Nido"
CUENTA=github-nido@$PROYECTO.iam.gserviceaccount.com
for ROL in roles/firebasehosting.admin roles/firebaserules.admin roles/datastore.user roles/datastore.indexAdmin roles/serviceusage.serviceUsageConsumer roles/firebase.viewer; do
  gcloud projects add-iam-policy-binding $PROYECTO --member="serviceAccount:$CUENTA" --role="$ROL" --condition=None --quiet > /dev/null && echo "OK $ROL"
done
gcloud iam workload-identity-pools create github --location=global --display-name="GitHub"
gcloud iam workload-identity-pools providers create-oidc github --location=global --workload-identity-pool=github \
  --display-name="GitHub" --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition="assertion.repository=='$REPO'"
gcloud iam service-accounts add-iam-policy-binding $CUENTA --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$NUMERO/locations/global/workloadIdentityPools/github/attribute.repository/$REPO"
echo "WIF_PROVIDER: projects/$NUMERO/locations/global/workloadIdentityPools/github/providers/github"
```

3. La última línea muestra el **número del proyecto**. Cópialo en los dos workflows (`publicar-web.yml` y `avisos.yml`), en `NUMERO_DEL_PROYECTO`.

Solo da permiso a **este** repositorio (`attribute-condition`): ningún otro repo puede publicar en Nido, y este repo no puede tocar Santoña.

## Paso 7 · Primera publicación

1. Con el número puesto, cualquier cambio en `main` publica la web. También se puede lanzar a mano: GitHub → *Actions* → *Publicar web en Firebase* → *Run workflow*.
2. Al terminar, la web está en **https://nido-familia-app.web.app** y las claves de avisos ya están creadas.
3. Los avisos empiezan solos (GitHub → *Actions* → *Avisos al móvil*). La primera ronda puede tardar hasta una hora en aparecer.

## Paso 8 · Probar

1. Abre https://nido-familia-app.web.app en el móvil.
   - **Android (Chrome):** menú ⋮ → *Instalar aplicación*.
   - **iPhone (Safari):** botón Compartir → *Añadir a pantalla de inicio* → abre Nido desde el icono (iOS 16.4 o posterior).
2. Crea tu grupo, activa los avisos y añade a tu familia.
3. Crea una actividad para dentro de 40 minutos, con aviso, y marca quién la lleva: el aviso llega unos 30 minutos antes.
4. En la notificación, pulsa **«Repetir en 5 min»** (Android) o tócala y elige *Repetir en 5 min* (iPhone).

## Mantenimiento

- **Ver si los avisos funcionan:** GitHub → *Actions* → *Avisos al móvil* → la última ronda dice cuántas notificaciones entregó.
- **Probar sin enviar nada:** `node scripts/avisos.mjs --prueba` (con credenciales de Google en tu ordenador).
- **Pruebas de la lógica de avisos:** `node scripts/probar.mjs` (se ejecutan solas antes de cada publicación).
- **Cambiar la app:** se edita en `src/` y se sube a `main`. En unos 2 minutos está publicada; los móviles se actualizan solos al volver a abrirla.
