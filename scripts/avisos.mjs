// Envía los avisos de Nido al móvil (Web Push). Lo lanza GitHub Actions cada 5 minutos (workflow avisos.yml).
//  · Avisos programados: busca en families/*/alarms los que tocaban desde la ronda anterior (como mucho 30 min
//    atrás, porque el aviso es 30 min antes: si GitHub se retrasa, el aviso llega igual antes de que empiece).
//  · "Repetir en 5 min": colección "repetir" (la escribe el botón de la notificación).
//  · Mensajes a la familia: families/*/notices con enviado == false.
//  · Claves VAPID: la primera vez las crea (la privada nunca sale de la base de datos).
// Uso: node scripts/avisos.mjs [--claves] [--prueba]   (--prueba: muestra lo que enviaría, sin enviar)
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import webpush from 'web-push';
import { TZS, localParts, REPEAT_MIN, MAX_REPEATS, destinatarios, ADELANTO, LEAD, addDays, resumenDia, textoResumen } from '../src/alarmas.js';
import { estadoPlus } from '../src/plus.js';

const PROJECT = process.env.FIREBASE_PROJECT || 'nido-familia-app';
const SOLO_CLAVES = process.argv.includes('--claves');
const PRUEBA = process.argv.includes('--prueba');
initializeApp({ credential: applicationDefault(), projectId: PROJECT });
const db = getFirestore();

// 1) Claves
const secreto = db.doc('secreto/vapid');
let claves = (await secreto.get()).data();
if (!claves) {
  const k = webpush.generateVAPIDKeys();
  claves = { publica: k.publicKey, privada: k.privateKey };
  await secreto.set(claves);
  console.log('Claves de avisos creadas');
}
await db.doc('info/vapid').set({ publica: claves.publica });
if (SOLO_CLAVES) process.exit(0);
webpush.setVapidDetails('mailto:juegosmaestrooficial@gmail.com', claves.publica, claves.privada);

const ahora = new Date();
const reloj = db.doc('meta/reloj');
const ultima = (await reloj.get()).get('ultima')?.toDate?.() || new Date(ahora.getTime() - 6 * 60000);
// Ventana de minutos a revisar: desde la ronda anterior hasta ahora, como mucho 30 min atrás.
const desde = Math.max(ultima.getTime(), ahora.getTime() - 30 * 60000);
const minutos = [];
for (let t = Math.floor(desde / 60000) * 60000 + 60000; t <= ahora.getTime(); t += 60000) minutos.push(new Date(t));
// Los avisos con poca antelación (a la hora, 10 min) se adelantan hasta ADELANTO minutos: mejor un poco antes que tarde.
const futuros = [];
for (let t = Math.floor(ahora.getTime() / 60000) * 60000 + 60000; t <= ahora.getTime() + ADELANTO * 60000; t += 60000) futuros.push(new Date(t));
let enviados = 0;

/** Guarda la entrega y manda la notificación a todos los móviles de una persona. */
async function entregar(uid, fid, titulo, texto, tag, veces = 0) {
  const subs = (await db.collection(`users/${uid}/subs`).get()).docs;
  if (!subs.length) return 0;
  const ref = db.collection('entregas').doc();
  await ref.set({ uid, fid, titulo, texto, tag: tag || '', veces, expira: Timestamp.fromMillis(Date.now() + 24 * 3600e3) });
  const carga = JSON.stringify({ t: titulo, b: texto, tag: tag || ref.id, id: veces < MAX_REPEATS ? ref.id : '', url: '/#hoy' });
  let ok = 0;
  await Promise.all(subs.map(async (s) => {
    const { endpoint, keys } = s.data();
    try { await webpush.sendNotification({ endpoint, keys }, carga, { TTL: 1800, urgency: 'high' }); ok++; }
    catch (err) { if (err.statusCode === 404 || err.statusCode === 410) await s.ref.delete(); else console.warn('Fallo al enviar', err.statusCode || err.message); }
  }));
  return ok;
}

/** Envía a varios miembros de una familia, saltando a quien ya no está, no tiene móvil o tiene los avisos en silencio. */
async function aMiembros(fid, ids, titulo, texto, tag) {
  ids = [...new Set(ids || [])].filter(Boolean);
  if (!ids.length) return 0;
  const ms = await db.getAll(...ids.map((u) => db.doc(`families/${fid}/members/${u}`)));
  let n = 0;
  for (const m of ms) {
    if (!m.exists || m.get('virtual') || m.get('muted') === true) continue;
    if (PRUEBA) { console.log(' ·', m.get('name'), '←', titulo, '|', texto); continue; }
    n += await entregar(m.id, fid, titulo, texto, tag);
  }
  return n;
}

// 2) Avisos programados
const claves2 = new Map(); // clave → fecha local (para "hasta" y para no repetir)
const adelantadas = new Set(); // claves de los próximos minutos: solo valen para avisos de poca antelación
for (const tz of TZS) for (const [lista, fut] of [[minutos, false], [futuros, true]]) for (const m of lista) {
  const lp = localParts(m, tz);
  for (const k of [`${tz}|w${lp.dow}|${lp.hm}`, `${tz}|d${lp.date}|${lp.hm}`]) {
    if (claves2.has(k)) continue;
    claves2.set(k, lp.date);
    if (fut) adelantadas.add(k);
  }
}
const lista = [...claves2.keys()];
const vistos = new Set();
for (let i = 0; i < lista.length; i += 30) {
  const q = await db.collectionGroup('alarms').where('keys', 'array-contains-any', lista.slice(i, i + 30)).get();
  for (const d of q.docs) {
    if (vistos.has(d.ref.path)) continue;
    vistos.add(d.ref.path);
    const fid = d.ref.parent.parent.id;
    const { tz, slots = [], skip = [], cambios = null } = d.data();
    for (const s of slots) {
      const k = s.date ? `${tz}|d${s.date}|${s.hm}` : `${tz}|w${s.dow}|${s.hm}`;
      const fecha = claves2.get(k);
      if (!fecha) continue;
      if (adelantadas.has(k) && !((s.lead ?? LEAD) <= 10)) continue; // aún no toca: solo se adelantan los de poca antelación
      const dia = addDays(fecha, -(s.off || 0)); // día de la actividad (el aviso puede caer la víspera)
      if (s.until && dia > s.until) continue;
      if (s.kind !== 'shopwarn' && skip.includes(dia)) continue; // ese día no se hace (festivo, compra cambiada…)
      // Una sola vez por aviso y día, aunque dos rondas se solapen
      const marca = db.doc(`enviados/${fid}_${d.id}_${fecha}_${s.hm.replace(':', '')}_${s.kind}`);
      if (!PRUEBA) { try { await marca.create({ fecha: FieldValue.serverTimestamp() }); } catch (e) { continue; } }
      try {
        if (s.kind === 'shopwarn') {
          const todos = (await db.collection(`families/${fid}/members`).get()).docs.map((x) => x.id);
          enviados += await aMiembros(fid, todos, s.title, s.body, `festivo-${fecha}`);
        } else if (s.kind === 'shop') {
          const falta = (await db.collection(`families/${fid}/shop`).where('done', '==', false).count().get()).data().count;
          if (!falta) continue;
          const todos = (await db.collection(`families/${fid}/members`).get()).docs.map((x) => x.id);
          enviados += await aMiembros(fid, todos, s.title, `Faltan ${falta} ${falta === 1 ? 'producto' : 'productos'} en la lista`, `compra-${fecha}`);
        } else {
          // «No puedo» / «Voy yo»: ese día el aviso va a quien lo ha cogido (o a nadie si aún falta alguien)
          const para = destinatarios(s, fecha, cambios);
          if (para) enviados += await aMiembros(fid, para, s.title, s.body, `${d.id}-${fecha}-${s.hm}`);
        }
      } catch (e) { console.error('Fallo en aviso', d.ref.path, e.message); }
    }
  }
}

// 3) "Repetir en 5 min"
const repetir = await db.collection('repetir').where('pedido', '<=', Timestamp.fromMillis(ahora.getTime() - (REPEAT_MIN * 60 - 30) * 1000)).limit(300).get();
for (const r of repetir.docs) {
  try {
    const e = await db.doc(`entregas/${r.id}`).get();
    if (e.exists && !PRUEBA) {
      const { uid, fid, titulo, texto, tag, veces = 0 } = e.data();
      const sigue = await db.doc(`families/${fid}/members/${uid}`).get();
      if (sigue.exists) enviados += await entregar(uid, fid, titulo, `Repetido · ${texto}`.replace(/ · $/, ''), tag, veces + 1);
    }
  } catch (err) { console.error('Fallo al repetir', r.id, err.message); }
  if (!PRUEBA) await r.ref.delete();
}

// 4) Mensajes a la familia ("Avisar a la familia")
const msgs = await db.collectionGroup('notices').where('enviado', '==', false).limit(200).get();
for (const m of msgs.docs) {
  const fid = m.ref.parent.parent.id;
  const d = m.data();
  try {
    const de = await db.doc(`families/${fid}/members/${d.by}`).get();
    const fam = await db.doc(`families/${fid}`).get();
    enviados += await aMiembros(fid, (d.to || []).filter((x) => x !== d.by), `${de.get('name') || 'Tu familia'} · ${fam.get('name') || 'Nido'}`, String(d.text || '').slice(0, 180), `msg-${m.id}`);
  } catch (err) { console.error('Fallo en mensaje', m.ref.path, err.message); }
  if (!PRUEBA) await m.ref.update({ enviado: true });
}

// 4b) Alguien pide entrar con el código general: aviso a los administradores del grupo
// (mientras Firebase prepara el índice nuevo, esta consulta puede fallar unos minutos: se salta sin parar el resto)
const pide = await db.collectionGroup('solicitudes').where('avisado', '==', false).limit(100).get()
  .catch((e) => { console.warn('Solicitudes: aún no disponible', e.message); return { docs: [], size: 0 }; });
for (const p of pide.docs) {
  const fid = p.ref.parent.parent.id;
  try {
    const admins = (await db.collection(`families/${fid}/members`).where('admin', '==', true).get()).docs.map((x) => x.id);
    const fam = await db.doc(`families/${fid}`).get();
    enviados += await aMiembros(fid, admins, `Quiere entrar en ${fam.get('name') || 'tu grupo'}`, `${String(p.get('name') || 'Alguien').slice(0, 40)} ha usado el código del grupo. Entra en Nido para aceptarle o rechazarle.`, `pide-${p.id}`);
  } catch (err) { console.error('Fallo en solicitud', p.ref.path, err.message); }
  if (!PRUEBA) await p.ref.update({ avisado: true });
}

// 4c) Resumen del día (Nido Plus): a quien lo ha pedido, a la hora que eligió
const DN = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const horasRes = new Map(); // "tz|HH:MM" → fecha local
for (const tz of TZS) for (const m of minutos) { const lp = localParts(m, tz); horasRes.set(`${tz}|${lp.hm}`, lp); }
let resumenes = 0;
const kr = [...horasRes.keys()];
for (let i = 0; i < kr.length; i += 30) {
  const q = await db.collectionGroup('members').where('resumenKey', 'in', kr.slice(i, i + 30)).get()
    .catch((e) => { console.warn('Resumen: aún no disponible', e.message); return { docs: [] }; });
  for (const m of q.docs) {
    const fid = m.ref.parent.parent.id, lp = horasRes.get(m.get('resumenKey'));
    try {
      const fam = await db.doc(`families/${fid}`).get();
      if (!fam.exists || !estadoPlus(fam.data()).activo) continue;
      if (!PRUEBA) { try { await db.doc(`enviados/resumen_${fid}_${m.id}_${lp.date}`).create({ fecha: FieldValue.serverTimestamp() }); } catch (e) { continue; } }
      const leer = async (c) => (await db.collection(`families/${fid}/${c}`).get()).docs.map((x) => ({ id: x.id, ...x.data() }));
      const [events, tasks, meds, miembros] = await Promise.all(['events', 'tasks', 'meds', 'members'].map(leer));
      const nombres = Object.fromEntries(miembros.map((x) => [x.id, x.name]));
      const texto = textoResumen(resumenDia({ events, tasks, meds }, m.id, lp.date, nombres));
      if (!texto) continue; // hoy no tiene nada: no se molesta
      const n = await aMiembros(fid, [m.id], `Tu día · ${DN[lp.dow]} ${+lp.date.slice(8)}`, texto, `resumen-${lp.date}`);
      enviados += n; resumenes += n || (PRUEBA ? 1 : 0);
    } catch (e) { console.error('Fallo en resumen', m.ref.path, e.message); }
  }
}

// 5) Limpieza y hora de esta ronda
if (!PRUEBA) {
  const viejas = await db.collection('entregas').where('expira', '<', Timestamp.now()).limit(300).get();
  const viejos = await db.collection('enviados').where('fecha', '<', Timestamp.fromMillis(Date.now() - 3 * 864e5)).limit(300).get();
  const b = db.batch(); [...viejas.docs, ...viejos.docs].forEach((x) => b.delete(x.ref)); if (viejas.size || viejos.size) await b.commit();
  await reloj.set({ ultima: Timestamp.fromDate(ahora) });
}
console.log(`Avisos: ${minutos.length} min revisados, ${vistos.size} con aviso, ${repetir.size} repetidos, ${msgs.size} mensajes, ${pide.size} solicitudes, ${resumenes} resúmenes, ${enviados} notificaciones entregadas`);
