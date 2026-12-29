// DEMO de Nido: imitación de Firestore que guarda todo en este navegador (localStorage), sin servidor.
// Mismos nombres que firebase/firestore, para usar el código real de la app. Nada sale del móvil.
import { sembrar } from './datos.js';
const CLAVE = 'nido.demo.db';
const TS = (x) => (x && x.__ts ? { toMillis: () => x.__ts, toDate: () => new Date(x.__ts), seconds: Math.floor(x.__ts / 1000) } : x);
const conv = (v) => (v && typeof v === 'object' ? (v.__ts ? TS(v) : Array.isArray(v) ? v.map(conv) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, conv(x)]))) : v);
const enc = (v) => (v && typeof v === 'object' ? (typeof v.toMillis === 'function' ? { __ts: v.toMillis() } : Array.isArray(v) ? v.map(enc) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)]))) : v);
let docs = {};
const cargar = () => { try { docs = JSON.parse(localStorage.getItem(CLAVE) || 'null'); } catch (e) { docs = null; } if (!docs) { docs = sembrar(); guardar(); } };
const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(docs)); } catch (e) {} };
cargar();
const oyentes = new Set();
const avisar = () => setTimeout(() => oyentes.forEach((f) => f()), 0);
// Si la demo está abierta en otra pestaña, los cambios se ven aquí también
addEventListener('storage', (e) => { if (e.key === CLAVE) { cargar(); avisar(); } });

const autoId = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[b % 62]).join('');
class DocRef { constructor(path) { this.path = path; this.id = path.split('/').at(-1); this.type = 'document'; } }
class ColRef { constructor(path) { this.path = path; this.id = path.split('/').at(-1); this.type = 'collection'; } }
export const initializeFirestore = () => ({}); export const getFirestore = () => ({}); export const connectFirestoreEmulator = () => {};
export const persistentLocalCache = () => ({}); export const persistentMultipleTabManager = () => ({});
export function collection(_db, ...s) { return new ColRef((_db instanceof DocRef ? [_db.path, ...s] : s).join('/')); }
export function doc(a, ...s) { if (a instanceof ColRef) return new DocRef(a.path + '/' + (s[0] || autoId())); return new DocRef(s.join('/')); }
const snapDoc = (path) => { const d = docs[path]; return { id: path.split('/').at(-1), ref: new DocRef(path), exists: () => !!d, data: () => (d ? conv(d) : undefined), get: (f) => (d ? conv(d)[f] : undefined), metadata: { hasPendingWrites: false } }; };
export const query = (col, ...c) => ({ col, c, type: 'query' });
export const where = (f, op, v) => ({ k: 'where', f, op, v }); export const orderBy = (f, dir = 'asc') => ({ k: 'order', f, dir }); export const limit = (n) => ({ k: 'limit', n });
function listar(q) {
  const col = q.col || q, pre = col.path + '/', depth = col.path.split('/').length + 1;
  let ds = Object.keys(docs).filter((p) => p.startsWith(pre) && p.split('/').length === depth).map(snapDoc);
  for (const c of q.c || []) {
    const val = (d) => { const x = d.data()[c.f]; return x && x.toMillis ? x.toMillis() : x; };
    if (c.k === 'where') ds = ds.filter((d) => ({ '==': (a) => a === c.v, '>=': (a) => a >= c.v, '<=': (a) => a <= c.v, '<': (a) => a < c.v, '>': (a) => a > c.v })[c.op](val(d)));
    if (c.k === 'order') ds.sort((a, b) => ((val(a) ?? 0) > (val(b) ?? 0) ? 1 : -1) * (c.dir === 'desc' ? -1 : 1));
    if (c.k === 'limit') ds = ds.slice(0, c.n);
  }
  return { docs: ds, size: ds.length, empty: !ds.length, forEach: (f) => ds.forEach(f), metadata: { hasPendingWrites: false } };
}
export async function getDoc(ref) { return snapDoc(ref.path); }
export async function getDocs(q) { return listar(q); }
export function onSnapshot(ref, a, b) {
  const cb = typeof a === 'function' ? a : b;
  let last = null;
  const f = () => { const s = ref instanceof DocRef ? snapDoc(ref.path) : listar(ref); const k = JSON.stringify(ref instanceof DocRef ? docs[ref.path] : s.docs.map((d) => [d.id, docs[d.ref.path]])); if (k !== last) { last = k; cb(s); } };
  oyentes.add(f); setTimeout(f, 0);
  return () => oyentes.delete(f);
}
function resolve(v, prev) {
  if (v && typeof v === 'object') {
    if (v.__st) return { __ts: Date.now() };
    if (v.__inc != null) return (typeof prev === 'number' ? prev : 0) + v.__inc;
    if (v.__au) return [...new Set([...(Array.isArray(prev) ? prev : []), ...v.__au])];
    if (v.__ar) return (Array.isArray(prev) ? prev : []).filter((x) => !v.__ar.includes(x));
    if (Array.isArray(v)) return v.map((x) => resolve(x));
    if (v.__ts) return v;
    const o = {}; for (const [k, x] of Object.entries(v)) { if (x && x.__del) continue; o[k] = resolve(x, prev && prev[k]); } return o;
  }
  return v;
}
function aplicar(w) {
  const cur = docs[w.path], data = enc(w.data);
  if (w.op === 'delete') { delete docs[w.path]; return; }
  if (w.op === 'set' && !w.merge) { docs[w.path] = resolve(data, {}); return; }
  const out = structuredClone(cur || {});
  if (w.op === 'update' && !cur) throw Object.assign(new Error('No existe: ' + w.path), { code: 'not-found' });
  for (const [k, x] of Object.entries(data)) {
    const parts = w.op === 'update' ? k.split('.') : [k]; let o = out;
    for (const p of parts.slice(0, -1)) { o[p] = o[p] && typeof o[p] === 'object' ? o[p] : {}; o = o[p]; }
    const last = parts.at(-1);
    if (x && x.__del) delete o[last]; else o[last] = resolve(x, o[last]);
  }
  docs[w.path] = out;
}
async function commit(writes) { writes.forEach(aplicar); guardar(); avisar(); }
export const setDoc = (ref, data, o = {}) => commit([{ op: 'set', path: ref.path, data, merge: !!o.merge }]);
export const updateDoc = (ref, data) => commit([{ op: 'update', path: ref.path, data }]);
export const deleteDoc = (ref) => commit([{ op: 'delete', path: ref.path }]);
export const addDoc = async (col, data) => { const ref = doc(col); await setDoc(ref, data); return ref; };
export function writeBatch() { const w = []; return { set: (r, d, o = {}) => w.push({ op: 'set', path: r.path, data: d, merge: !!o.merge }), update: (r, d) => w.push({ op: 'update', path: r.path, data: d }), delete: (r) => w.push({ op: 'delete', path: r.path }), commit: () => commit(w) }; }
export async function runTransaction(_db, fn) {
  const w = [];
  const tx = { get: async (r) => snapDoc(r.path), set: (r, d, o = {}) => { w.push({ op: 'set', path: r.path, data: d, merge: !!o.merge }); return tx; }, update: (r, d) => { w.push({ op: 'update', path: r.path, data: d }); return tx; }, delete: (r) => { w.push({ op: 'delete', path: r.path }); return tx; } };
  const out = await fn(tx); await commit(w); return out;
}
export const serverTimestamp = () => ({ __st: true }); export const increment = (n) => ({ __inc: n }); export const arrayUnion = (...v) => ({ __au: v }); export const arrayRemove = (...v) => ({ __ar: v }); export const deleteField = () => ({ __del: true });
export const Timestamp = { now: () => TS({ __ts: Date.now() }), fromMillis: (m) => TS({ __ts: m }) };
/** Borra la demo y vuelve a los datos de ejemplo. */
export function reiniciarDemo() { localStorage.removeItem(CLAVE); }
