// Versión de DEMOSTRACIÓN de Nido (https://nido-familia-app.web.app/demo/): la misma app, pero con una
// familia de ejemplo guardada solo en el navegador y un selector para ser Papá, Mamá, Hugo o Sara.
// No usa Firebase: no lee ni escribe datos reales y no manda avisos.
import { defineConfig } from 'vite';
const d = (f) => new URL('./demo/' + f, import.meta.url).pathname;
export default defineConfig({
  base: '/demo/',
  publicDir: false,
  define: { 'import.meta.env.VITE_DEMO': '"1"' },
  resolve: { alias: { 'firebase/app': d('app.js'), 'firebase/auth': d('auth.js'), 'firebase/firestore': d('firestore.js') } },
  build: { outDir: 'dist/demo', emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0 },
});
