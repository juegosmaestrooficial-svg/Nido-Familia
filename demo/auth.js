// DEMO de Nido: en vez de iniciar sesión, eliges quién eres con el selector de abajo.
import { PERSONAS } from './datos.js';
import { reiniciarDemo } from './firestore.js';
const CLAVE = 'nido.demo.yo';
const yo = () => { const v = localStorage.getItem(CLAVE); return PERSONAS.some((p) => p.id === v) ? v : 'papa'; };
export const getAuth = () => ({}); export const connectAuthEmulator = () => {};
export class GoogleAuthProvider {}
export const linkWithPopup = async () => { throw Object.assign(new Error('En la demo no hace falta cuenta'), { code: 'demo' }); };
export const signInWithPopup = linkWithPopup;
export const signInAnonymously = async () => {};
export function onAuthStateChanged(_a, cb) { setTimeout(() => cb({ uid: yo(), isAnonymous: false, email: 'demo' }), 0); return () => {}; }

// Selector de persona (abajo a la izquierda)
function selector() {
  if (document.getElementById('demoYo')) return;
  const st = document.createElement('style');
  st.textContent = `#demoYo{position:fixed;left:10px;bottom:calc(72px + env(safe-area-inset-bottom));z-index:9;display:flex;align-items:center;gap:6px;
    background:#1c2333;color:#fff;border-radius:999px;padding:5px 6px 5px 12px;font:600 13px/1 Inter,system-ui,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.3)}
    #demoYo select{min-height:32px;width:auto;padding:4px 8px;border-radius:999px;border:0;background:#fff;color:#1c2333;font:700 14px Inter,system-ui,sans-serif}
    #demoYo button{border:0;background:none;color:#ffc93c;font:700 12px Inter,system-ui,sans-serif;padding:6px 8px;min-height:32px}`;
  document.head.appendChild(st);
  const d = document.createElement('div'); d.id = 'demoYo';
  d.innerHTML = `<span>Demo · Eres</span><select aria-label="Cambiar de persona">${PERSONAS.map((p) => `<option value="${p.id}"${p.id === yo() ? ' selected' : ''}>${p.name}</option>`).join('')}</select><button type="button">Reiniciar</button>`;
  d.querySelector('select').addEventListener('change', (e) => { localStorage.setItem(CLAVE, e.target.value); location.reload(); });
  d.querySelector('button').addEventListener('click', (e) => {
    if (e.target.dataset.sure !== '1') { e.target.dataset.sure = '1'; e.target.textContent = '¿Seguro?'; return; }
    reiniciarDemo(); location.reload();
  });
  document.body.appendChild(d);
}
if (document.readyState === 'loading') addEventListener('DOMContentLoaded', selector); else selector();
