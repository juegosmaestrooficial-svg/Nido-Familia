// Ayuda para las pruebas de pantalla con el simulador de Firebase (no pasa por las reglas):
//   node pruebas/admin.mjs estado            → todos los documentos en JSON (fechas como {"__ts": milisegundos})
//   node pruebas/admin.mjs escribir '[...]'  → [{op:'set', path, data, merge?}]  (también {"__ts": ms} → fecha)
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
const db = getFirestore(initializeApp({ projectId: process.env.PROYECTO || 'demo-nido' }));
const plano = (v) => v instanceof Timestamp ? { __ts: v.toMillis() } : Array.isArray(v) ? v.map(plano)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plano(x)])) : v;
const fecha = (v) => v && typeof v === 'object' && '__ts' in v ? Timestamp.fromMillis(v.__ts) : Array.isArray(v) ? v.map(fecha)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fecha(x)])) : v;
const [, , que, arg] = process.argv;
if (que === 'estado') {
  const out = {};
  const recorre = async (cols) => { for (const c of cols) for (const d of (await c.get()).docs) { out[d.ref.path] = { data: plano(d.data()) }; await recorre(await d.ref.listCollections()); } };
  await recorre(await db.listCollections());
  // documentos que solo tienen subcolecciones (no salen en get) no importan aquí
  console.log(JSON.stringify({ docs: out }));
} else if (que === 'escribir') {
  const b = db.batch();
  for (const w of JSON.parse(arg)) w.op === 'delete' ? b.delete(db.doc(w.path)) : b.set(db.doc(w.path), fecha(w.data), { merge: !!w.merge });
  await b.commit(); console.log('ok');
}
process.exit(0);
