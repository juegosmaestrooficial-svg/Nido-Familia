// Arranque de Nido. Firebase pesa mucho: primero se pinta la pantalla de carga y el tema,
// y después se carga la app con Firebase (como en la Guía de Santoña).
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/latin-800.css';
import './styles.css';

try { const t = localStorage.getItem('nido.theme'); if (t) document.documentElement.dataset.theme = t; } catch (e) {}

const ir = () => import('./app.js').catch((e) => {
  console.error(e);
  const v = document.getElementById('view');
  if (v) v.innerHTML = '<div class="empty" style="margin-top:40px">No se pudo abrir Nido. Comprueba la conexión y vuelve a abrirla.</div>';
});
if (document.readyState === 'complete') setTimeout(ir, 0); else addEventListener('load', () => setTimeout(ir, 0), { once: true });
