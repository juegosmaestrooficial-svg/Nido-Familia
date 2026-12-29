// Pruebas de las reglas de seguridad (firestore.rules) contra el simulador oficial de Firebase.
// Se lanzan en GitHub (workflow «Probar rama»), nunca contra el proyecto real:
//   firebase emulators:exec --only firestore,auth --project demo-nido "node pruebas/reglas.mjs"
// Cada persona es una sesión anónima distinta, como en los móviles. Los datos de partida se crean
// con la cuenta de administración del simulador, que no pasa por las reglas.
import assert from 'node:assert';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInAnonymously } from 'firebase/auth';
import {
  getFirestore, connectFirestoreEmulator, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, writeBatch,
  serverTimestamp, Timestamp, deleteField,
} from 'firebase/firestore';
import { initializeApp as adminApp } from 'firebase-admin/app';
import { getFirestore as adminDb, Timestamp as ATs } from 'firebase-admin/firestore';

const PROYECTO = 'demo-nido';
process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
const adm = adminDb(adminApp({ projectId: PROYECTO }));

let n = 0;
async function persona(nombre) {
  const app = initializeApp({ apiKey: 'demo', projectId: PROYECTO, authDomain: 'demo' }, nombre + (n++));
  const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const { user } = await signInAnonymously(auth);
  return { nombre, uid: user.uid, db, app };
}
const resultados = [];
async function debe(txt, permitido, fn) {
  let ok = true, err = '';
  try { await fn(); } catch (e) { ok = false; err = e.code || e.message; }
  const bien = ok === permitido && (ok || /permission|PERMISSION/.test(err));
  resultados.push([bien, txt, ok ? 'permitido' : 'denegado ' + err]);
  console.log(`${bien ? '✔' : '✘'} ${txt}  →  ${ok ? 'permitido' : 'denegado'}${bien ? '' : '  [' + err + ']'}`);
}
const SI = true, NO = false;

const A = await persona('Admin'), M = await persona('Miembro'), X = await persona('Desconocido'), Y = await persona('Invitada'), Z = await persona('Otro');
const F = 'fam1', GEN = 'GEN111', PERS = 'PERS11', VIEJO = 'VIEJO1', CAD = 'CADU11';
const ahora = Date.now(), dias = (d) => ATs.fromMillis(ahora + d * 864e5);
const b = adm.batch();
b.set(adm.doc(`families/${F}`), { name: 'Familia Prueba', code: GEN, createdBy: A.uid, region: 'ES-CB', tz: 'Europe/Madrid' });
b.set(adm.doc(`families/${F}/members/${A.uid}`), { name: 'Mamá', color: '#f00', admin: true, virtual: false });
b.set(adm.doc(`families/${F}/members/${M.uid}`), { name: 'Papá', color: '#00f', admin: false, virtual: false });
for (const [id, code] of [['V1', PERS], ['V2', VIEJO], ['V3', CAD], ['V4', null]]) b.set(adm.doc(`families/${F}/members/${id}`), { name: 'Hijo ' + id, color: '#0f0', admin: false, virtual: true, ...(code ? { code } : {}) });
b.set(adm.doc(`invites/${GEN}`), { familyId: F, createdBy: A.uid, famName: 'Familia Prueba' });
b.set(adm.doc(`invites/${PERS}`), { familyId: F, memberId: 'V1', createdBy: A.uid, name: 'Hijo V1', expira: dias(7) });
b.set(adm.doc(`invites/${VIEJO}`), { familyId: F, memberId: 'V2', createdBy: A.uid, name: 'Hijo V2' }); // de antes: sin caducidad
b.set(adm.doc(`invites/${CAD}`), { familyId: F, memberId: 'V3', createdBy: A.uid, name: 'Hijo V3', expira: dias(-1) });
for (const col of ['events', 'tasks', 'shop', 'meds', 'notes', 'contacts', 'log', 'notices', 'settings', 'alarms', 'festivos']) b.set(adm.doc(`families/${F}/${col}/d1`), { by: A.uid, title: 'dato de niños y medicinas' });
b.set(adm.doc(`users/${A.uid}`), { families: [F], current: F });
await b.commit();

console.log('\n— Nadie de fuera puede leer ni escribir el grupo —');
const fx = (p) => doc(X.db, p);
await debe('Desconocido lee la familia', NO, () => getDoc(fx(`families/${F}`)));
await debe('Desconocido lista los miembros', NO, () => getDocs(collection(X.db, `families/${F}/members`)));
await debe('Desconocido lee la ficha de la administradora', NO, () => getDoc(fx(`families/${F}/members/${A.uid}`)));
for (const col of ['events', 'tasks', 'shop', 'meds', 'notes', 'contacts', 'log', 'notices', 'settings', 'alarms', 'festivos', 'solicitudes']) {
  await debe(`Desconocido lista ${col}`, NO, () => getDocs(collection(X.db, `families/${F}/${col}`)));
  if (col !== 'solicitudes') await debe(`Desconocido lee ${col}/d1`, NO, () => getDoc(fx(`families/${F}/${col}/d1`)));
}
await debe('Desconocido escribe una actividad', NO, () => setDoc(fx(`families/${F}/events/x`), { by: X.uid, title: 'x' }));
await debe('Desconocido borra un medicamento', NO, () => deleteDoc(fx(`families/${F}/meds/d1`)));
await debe('Desconocido cambia el nombre del grupo', NO, () => updateDoc(fx(`families/${F}`), { name: 'hackeado' }));
await debe('Desconocido lee la cuenta de la administradora', NO, () => getDoc(fx(`users/${A.uid}`)));
await debe('Desconocido lista los códigos de invitación', NO, () => getDocs(collection(X.db, 'invites')));
await debe('Desconocido se mete como miembro con el código general (como antes)', NO, () =>
  setDoc(fx(`families/${F}/members/${X.uid}`), { name: 'X', color: '#000', role: '', admin: false, virtual: false, joinCode: GEN, joinedAt: serverTimestamp() }));
await debe('Desconocido se mete como administrador', NO, () =>
  setDoc(fx(`families/${F}/members/${X.uid}`), { name: 'X', color: '#000', admin: true, virtual: false }));

console.log('\n— Código general: solo deja PEDIR entrar —');
await debe('Desconocido mira el código general', SI, () => getDoc(fx(`invites/${GEN}`)));
await debe('Desconocido pide entrar con un código falso', NO, () => setDoc(fx(`families/${F}/solicitudes/${X.uid}`), { name: 'X', color: '#000', joinCode: 'MAL111', at: serverTimestamp(), avisado: false }));
await debe('Desconocido pide entrar en nombre de otro', NO, () => setDoc(fx(`families/${F}/solicitudes/${Y.uid}`), { name: 'Y', color: '#000', joinCode: GEN, at: serverTimestamp(), avisado: false }));
await debe('Desconocido pide entrar con datos de más', NO, () => setDoc(fx(`families/${F}/solicitudes/${X.uid}`), { name: 'X', color: '#000', joinCode: GEN, at: serverTimestamp(), avisado: false, admin: true }));
await debe('Desconocido pide entrar con el código general', SI, () => setDoc(fx(`families/${F}/solicitudes/${X.uid}`), { name: 'X', color: '#000', joinCode: GEN, at: serverTimestamp(), avisado: false }));
await debe('…puede mirar su propia solicitud', SI, () => getDoc(fx(`families/${F}/solicitudes/${X.uid}`)));
await debe('…puede mirar si ya tiene ficha (aún no)', SI, async () => assert.ok(!(await getDoc(fx(`families/${F}/members/${X.uid}`))).exists()));
await debe('…pero sigue sin poder leer la familia', NO, () => getDoc(fx(`families/${F}`)));
await debe('…ni las actividades', NO, () => getDocs(collection(X.db, `families/${F}/events`)));
await debe('…ni puede cambiar su solicitud', NO, () => updateDoc(fx(`families/${F}/solicitudes/${X.uid}`), { avisado: true }));
await debe('Un miembro normal NO ve las solicitudes', NO, () => getDocs(collection(M.db, `families/${F}/solicitudes`)));
await debe('Un miembro normal NO puede aceptar', NO, async () => {
  const w = writeBatch(M.db); w.set(doc(M.db, `families/${F}/members/${X.uid}`), { name: 'X', color: '#000', admin: false, virtual: false }); w.delete(doc(M.db, `families/${F}/solicitudes/${X.uid}`)); await w.commit();
});
await debe('La administradora ve las solicitudes', SI, async () => assert.strictEqual((await getDocs(collection(A.db, `families/${F}/solicitudes`))).size, 1));
await debe('La administradora no puede meter a alguien que no lo ha pedido', NO, () =>
  setDoc(doc(A.db, `families/${F}/members/${Z.uid}`), { name: 'Z', color: '#000', admin: false, virtual: false }));
await debe('La administradora no puede aceptarlo directamente como administrador', NO, async () => {
  const w = writeBatch(A.db); w.set(doc(A.db, `families/${F}/members/${X.uid}`), { name: 'X', color: '#000', admin: true, virtual: false }); w.delete(doc(A.db, `families/${F}/solicitudes/${X.uid}`)); await w.commit();
});
await debe('La administradora acepta al que lo pidió', SI, async () => {
  const w = writeBatch(A.db); w.set(doc(A.db, `families/${F}/members/${X.uid}`), { name: 'X', color: '#000', role: '', admin: false, virtual: false, joinCode: GEN, aceptadoPor: A.uid, joinedAt: serverTimestamp() }); w.delete(doc(A.db, `families/${F}/solicitudes/${X.uid}`)); await w.commit();
});
await debe('…y ya puede leer la familia', SI, () => getDoc(fx(`families/${F}`)));
await debe('Quien ya es miembro no puede volver a pedir entrar', NO, () => setDoc(fx(`families/${F}/solicitudes/${X.uid}`), { name: 'X', color: '#000', joinCode: GEN, at: serverTimestamp(), avisado: false }));
await debe('Otro pide entrar y se retira él mismo', SI, async () => {
  await setDoc(doc(Z.db, `families/${F}/solicitudes/${Z.uid}`), { name: 'Z', color: '#000', joinCode: GEN, at: serverTimestamp(), avisado: false });
  await deleteDoc(doc(Z.db, `families/${F}/solicitudes/${Z.uid}`));
});

console.log('\n— Enlaces personales: un solo uso, 7 días, anulables —');
const claim = (P, code, mid, borrar = true) => { const w = writeBatch(P.db);
  w.set(doc(P.db, `families/${F}/members/${P.uid}`), { name: 'Hijo', color: '#0f0', role: '', admin: false, virtual: false, joinCode: code, claimedFrom: mid, joinedAt: serverTimestamp() });
  w.delete(doc(P.db, `families/${F}/members/${mid}`)); if (borrar) w.delete(doc(P.db, `invites/${code}`));
  w.set(doc(P.db, `users/${P.uid}`), { families: [F], current: F }, { merge: true }); return w.commit(); };
await debe('Enlace antiguo (sin caducidad): no se puede ni mirar', NO, () => getDoc(doc(Y.db, `invites/${VIEJO}`)));
await debe('Enlace antiguo: no deja entrar', NO, () => claim(Y, VIEJO, 'V2'));
await debe('Enlace caducado: no se puede ni mirar', NO, () => getDoc(doc(Y.db, `invites/${CAD}`)));
await debe('Enlace caducado: no deja entrar', NO, () => claim(Y, CAD, 'V3'));
await debe('Enlace vigente: se puede mirar', SI, () => getDoc(doc(Y.db, `invites/${PERS}`)));
await debe('Enlace vigente sin gastarlo (sin borrarlo): no deja entrar', NO, () => claim(Y, PERS, 'V1', false));
await debe('Enlace vigente usado para otra persona del grupo: no deja entrar', NO, () => claim(Y, PERS, 'V4'));
await debe('Enlace vigente: entra y lo gasta', SI, () => claim(Y, PERS, 'V1'));
await debe('…ya puede leer la familia', SI, () => getDoc(doc(Y.db, `families/${F}`)));
await debe('El mismo enlace por segunda vez: no deja entrar', NO, () => claim(Z, PERS, 'V1'));

console.log('\n— Quién puede crear o anular enlaces —');
const nuevo = (P, code, mid, exp) => { const w = writeBatch(P.db);
  w.update(doc(P.db, `families/${F}/members/${mid}`), { code, codeExp: exp });
  w.set(doc(P.db, `invites/${code}`), { familyId: F, memberId: mid, createdBy: P.uid, name: 'Hijo', color: '#0f0', role: '', expira: exp }); return w.commit(); };
await debe('Un miembro normal no crea enlaces personales', NO, () => nuevo(M, 'NOADM1', 'V4', Timestamp.fromMillis(Date.now() + 7 * 864e5)));
await debe('La administradora no puede crear uno de más de 7 días', NO, () => nuevo(A, 'LARGO1', 'V4', Timestamp.fromMillis(Date.now() + 8 * 864e5)));
await debe('La administradora no puede crear uno ya caducado', NO, () => nuevo(A, 'VIEJO2', 'V4', Timestamp.fromMillis(Date.now() - 1000)));
await debe('La administradora crea uno de 7 días', SI, () => nuevo(A, 'BUENO1', 'V4', Timestamp.fromMillis(Date.now() + 7 * 864e5)));
await debe('La administradora lo anula', SI, async () => { const w = writeBatch(A.db); w.delete(doc(A.db, 'invites/BUENO1')); w.update(doc(A.db, `families/${F}/members/V4`), { code: deleteField(), codeExp: deleteField() }); await w.commit(); });
await debe('El enlace anulado ya no existe para nadie', SI, async () => assert.ok(!(await getDoc(doc(Z.db, 'invites/BUENO1'))).exists()));
await debe('Un miembro normal no crea el código general', NO, async () => { const w = writeBatch(M.db); w.update(doc(M.db, `families/${F}`), { code: 'GEN222' }); w.set(doc(M.db, 'invites/GEN222'), { familyId: F, createdBy: M.uid }); await w.commit(); });
await debe('La administradora cambia el código general', SI, async () => { const w = writeBatch(A.db); w.update(doc(A.db, `families/${F}`), { code: 'GEN333' }); w.set(doc(A.db, 'invites/GEN333'), { familyId: F, createdBy: A.uid, famName: 'Familia Prueba' }); w.delete(doc(A.db, `invites/${GEN}`)); await w.commit(); });
await debe('Con el código general viejo ya no se puede pedir entrar', NO, () => setDoc(doc(Z.db, `families/${F}/solicitudes/${Z.uid}`), { name: 'Z', color: '#000', joinCode: GEN, at: serverTimestamp(), avisado: false }));

console.log('\n— Dentro del grupo: cada uno firma lo suyo —');
const md = (p) => doc(M.db, p);
await debe('Miembro apunta una actividad a su nombre', SI, () => setDoc(md(`families/${F}/events/e2`), { by: M.uid, title: 'Fútbol' }));
await debe('Miembro apunta algo en nombre de otro', NO, () => setDoc(md(`families/${F}/events/e3`), { by: A.uid, title: 'Fútbol' }));
await debe('Miembro cambia la firma de algo', NO, () => updateDoc(md(`families/${F}/events/d1`), { by: M.uid }));
await debe('Miembro marca una toma', SI, () => setDoc(md(`families/${F}/log/t1`), { med: 'd1', date: '2027-01-01', time: '09:00', by: M.uid, dio: M.uid, hora: '09:05', at: serverTimestamp() }));
await debe('Otra persona corrige esa toma (quién y hora)', SI, () => updateDoc(doc(A.db, `families/${F}/log/t1`), { dio: A.uid, hora: '09:10', corr: A.uid, corrAt: serverTimestamp() }));
await debe('Miembro se hace administrador', NO, () => updateDoc(md(`families/${F}/members/${M.uid}`), { admin: true }));
await debe('Miembro cambia la comunidad de festivos', NO, () => updateDoc(md(`families/${F}`), { region: 'ES-MD' }));
await debe('Administradora cambia la comunidad de festivos', SI, () => updateDoc(doc(A.db, `families/${F}`), { region: 'ES-CN-TF' }));
await debe('Miembro lee la cuenta de otro', NO, () => getDoc(md(`users/${A.uid}`)));

console.log('\n— Nido Plus: nadie se lo activa desde el móvil; fotos solo de los del grupo —');
const foto = (P, extra = {}) => setDoc(doc(collection(P.db, `families/${F}/fotos`)), { ref: 'events/d1', img: 'data:image/jpeg;base64,' + 'A'.repeat(1000), mini: 'data:image/jpeg;base64,AAAA', w: 10, h: 10, by: P.uid, at: serverTimestamp(), ...extra });
await debe('La administradora se pone Plus a mano', NO, () => updateDoc(doc(A.db, `families/${F}`), { plus: { hasta: Timestamp.fromMillis(Date.now() + 365 * 864e5) } }));
await debe('La administradora cambia la fecha de creación (para alargar el mes gratis)', NO, () => updateDoc(doc(A.db, `families/${F}`), { createdAt: Timestamp.fromMillis(Date.now()) }));
await debe('Crear un grupo que ya traiga Plus', NO, () => setDoc(doc(Z.db, 'families/famPlus'), { name: 'Trampa', code: 'TRAMPA', createdBy: Z.uid, plus: { hasta: Timestamp.fromMillis(Date.now() + 864e5) } }));
await debe('Un miembro sube una foto (fase de pruebas: todos tienen Plus)', SI, () => foto(M));
await debe('…y la ve la otra persona del grupo', SI, async () => assert.strictEqual((await getDocs(collection(A.db, `families/${F}/fotos`))).size, 1));
await debe('Un desconocido ve las fotos del grupo', NO, () => getDocs(collection(Z.db, `families/${F}/fotos`)));
await debe('Un desconocido sube una foto al grupo', NO, () => foto(Z));
await debe('Subir una foto firmada por otro', NO, () => foto(M, { by: A.uid }));
await debe('Subir una foto demasiado grande', NO, () => foto(M, { img: 'data:image/jpeg;base64,' + 'A'.repeat(820000) }));
await debe('Subir una foto con campos de más', NO, () => foto(M, { extra: 1 }));
await debe('Colgar una foto de algo que no es actividad, medicina o nota', NO, () => foto(M, { ref: 'members/x' }));
await debe('Cambiar una foto ya subida', NO, async () => { const q = await getDocs(collection(M.db, `families/${F}/fotos`)); await updateDoc(q.docs[0].ref, { w: 99 }); });
await debe('Borrar una foto', SI, async () => { const q = await getDocs(collection(M.db, `families/${F}/fotos`)); await deleteDoc(q.docs[0].ref); });
await debe('Apuntarse el resumen del día en su propia ficha', SI, () => updateDoc(doc(M.db, `families/${F}/members/${M.uid}`), { resumen: '08:00', resumenKey: 'Europe/Madrid|08:00' }));
await debe('Apuntarle el resumen a otro', NO, () => updateDoc(doc(M.db, `families/${F}/members/${A.uid}`), { resumen: '08:00', resumenKey: 'Europe/Madrid|08:00' }));

const mal = resultados.filter((r) => !r[0]);
console.log(`\nReglas: ${resultados.length - mal.length} de ${resultados.length} comprobaciones bien.`);
for (const P of [A, M, X, Y, Z]) await deleteApp(P.app);
if (mal.length) { console.log('FALLAN:', mal.map((r) => r[1]).join(' | ')); process.exit(1); }
process.exit(0);
