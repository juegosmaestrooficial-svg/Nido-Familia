# Nido · la casa en común

App familiar: agenda (extraescolares, quién lleva y quién recoge), tareas, lista de la compra, medicamentos, notas,
contactos y avisos al móvil 30 minutos antes. Web instalable (PWA) en Firebase, plan gratuito.

- `src/` — la app (Vite). `src/app.js` pantallas y lógica, `src/alarmas.js` cálculo de avisos, `src/config.js` configuración de Firebase.
- `public/` — manifest, service worker (`sw.js`: sin conexión + avisos), iconos, privacidad.
- `scripts/avisos.mjs` — envío de avisos (GitHub Actions, cada 5 min). `scripts/probar.mjs` — pruebas.
- `firestore.rules` — seguridad: cada familia solo ve lo suyo.

Cómo se publica y se configura: **[GUIA-PUBLICACION.md](GUIA-PUBLICACION.md)**.

Desarrollo: `npm install` y `npm run dev`.
