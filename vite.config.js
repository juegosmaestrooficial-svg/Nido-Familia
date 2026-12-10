import { defineConfig } from 'vite';

export default defineConfig({
  base: '/',              // rutas absolutas: la app también se abre en /unirse/CODIGO
  build: {
    outDir: 'dist',
    target: 'es2022',      // permite "await" al inicio de main.js
    assetsInlineLimit: 0,
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500, // Firebase ocupa ~600 kB; es normal
  },
  server: { host: true },
});
