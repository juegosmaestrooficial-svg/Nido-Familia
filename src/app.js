// Nido · app web (PWA) conectada a Firebase
import { initializeApp } from "firebase/app";
import { getAuth, onAuthStateChanged, signInAnonymously, GoogleAuthProvider, linkWithPopup, signInWithPopup } from "firebase/auth";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection, onSnapshot, writeBatch,
  serverTimestamp, arrayUnion, arrayRemove, deleteField, query, where, orderBy, limit, Timestamp, runTransaction
} from "firebase/firestore";
import { firebaseConfig } from "./config.js";
import { buildSlots, shopSlots, alarmDoc, replaceRefs, zona, avisa, LEAD, dowDe, addDays, cambiosDe } from "./alarmas.js";
import { festivoDe, REGIONES } from "./festivos.js";

/* ---------- Firebase ---------- */
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
let db;
try { db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
catch (e) { db = initializeFirestore(app, {}); }

/* ---------- Utilidades ---------- */
const $ = (s) => document.querySelector(s);
const applyTheme=()=>{let t='';try{t=localStorage.getItem('nido.theme')||''}catch(e){}if(t)document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme};applyTheme();

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const today = () => ymd(new Date());
const dow = () => new Date().getDay();
const toMin = (t) => { const [h, m] = String(t || "0:0").split(":").map(Number); return h * 60 + (m || 0); };
const fromMin = (m) => pad(Math.floor((((m % 1440) + 1440) % 1440) / 60)) + ":" + pad(((m % 60) + 60) % 60);
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const ms = (x) => (x?.toMillis ? x.toMillis() : +x || 0);
const fdate = (s) => (s ? s.split("-").reverse().join("/") : "");
const DN = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const DS = ["D", "L", "M", "X", "J", "V", "S"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const CATS = { extra: ["Extraescolar", "#7b5cd6"], recogida: ["Recogida", "#ef5a3a"], cole: ["Colegio", "#2a8bd6"], medico: ["Médico", "#d6366e"], cumple: ["Cumpleaños", "#e0a100"], otro: ["Otro", "#5d6577"] };
const SHOPC = ["Supermercado", "Carnicería", "Frutería", "Panadería", "Farmacia"];
const COLORS = ["#ef5a3a", "#2a8bd6", "#7b5cd6", "#e0a100", "#1f9d8b", "#d6366e", "#5d6577", "#8a5a2b"];
const TICK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const QUICK = ["Llego en 10 minutos", "La cena está lista", "Salgo ya a recogeros", "¿Alguien puede comprar pan?", "Llegaré tarde", "Ya estoy en casa"];
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const genCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

function toast(msg, t = 5000) { const el = $("#toast"); el.textContent = msg; el.classList.add("show"); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove("show"), t); }
async function run(p, ok) { try { await p; if (ok) toast(ok); } catch (e) { console.error(e); toast("No se pudo guardar (" + (e.code || e.message) + ")"); } }

/* ---------- Estado ---------- */
const COLS = ["events", "tasks", "shop", "meds", "notes", "contacts"];
const S = { propios: [], shopAlarm: undefined, shopPlanOk: false, propiosOk: false, shopPlan: null, uid: null, user: null, U: null, fid: null, fam: null, members: [], events: [], tasks: [], shop: [], meds: [], notes: [], contacts: [], log: {}, notices: [], ready: false };
let unsubs = [], unsubUser = null, tab = "hoy", filt = "", cur = null, installEvt = null, welcomeMode = false;
// Invitación personal: /unirse/CODIGO_PERSONAL?n=Nombre (cada persona creada tiene su propio código)
let pendingClaim = (() => {
  const q = new URLSearchParams(location.search);
  if (q.get("n")) return { n: q.get("n").slice(0, 40) };
  try { return JSON.parse(lsGet("nido.claim") || "null"); } catch (e) { return null; }
})();
if (pendingClaim) lsSet("nido.claim", JSON.stringify(pendingClaim));
let draftPeople = [];
let pendingJoin = (() => {
  const m = location.pathname.match(/\/unirse\/([A-Za-z0-9]{4,10})/) || location.search.match(/[?&]join=([A-Za-z0-9]{4,10})/);
  return m ? m[1].toUpperCase() : (lsGet("nido.join") || null);
})();
if (pendingJoin) { lsSet("nido.join", pendingJoin); try { history.replaceState(null, "", "/"); } catch (e) {} }
let pendingAviso = (() => {
  const q = new URLSearchParams(location.search);
  if (!q.get("aviso")) return null;
  const d = { deliveryId: q.get("aviso"), title: q.get("t") || "Aviso", body: q.get("b") || "" };
  try { history.replaceState(null, "", "/#hoy"); } catch (e) {}
  return d;
})();
const TABIC = {"hoy": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z\"/></svg>", "agenda": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"3\" y=\"5\" width=\"18\" height=\"16\" rx=\"2\"/><path d=\"M16 3v4M8 3v4M3 10h18\"/></svg>", "compra": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"9\" cy=\"20\" r=\"1.4\"/><circle cx=\"18\" cy=\"20\" r=\"1.4\"/><path d=\"M2 3h3l2.7 12.2a1 1 0 0 0 1 .8h9.6a1 1 0 0 0 1-.8L21 7H6\"/></svg>", "tareas": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M10 6h10M10 12h10M10 18h10M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5 2.5-2.5M3.5 18l1.5 1.5 2.5-2.5\"/></svg>", "salud": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z\"/><path d=\"M7 12h2.5l1.5-2.5 2 5 1.5-2.5H17\"/></svg>", "notas": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"4\" y=\"3\" width=\"16\" height=\"18\" rx=\"2\"/><path d=\"M8 8h8M8 12h8M8 16h5\"/></svg>", "familia": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.9\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/><path d=\"M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75\"/></svg>"};
const TABS = [["hoy", "Hoy"], ["agenda", "Agenda"], ["compra", "Compra"], ["tareas", "Tareas"], ["salud", "Salud"], ["notas", "Notas"], ["familia", "Familia"]];
if (TABS.some((t) => t[0] === location.hash.slice(1))) tab = location.hash.slice(1);
const FAB = { hoy: "event", agenda: "event", tareas: "task", compra: "shop", salud: "med", notas: "note", familia: "member" };

const fcol = (c) => collection(db, "families", S.fid, c);
const fdoc = (c, id) => doc(db, "families", S.fid, c, id);
const mem = (id) => S.members.find((m) => m.id === id);
const me = () => mem(S.uid);
const isAdmin = () => !!me()?.admin;
const pp = (id) => (mem(id) ? `<span class="pp">${av(id)}<b>${esc(nm(id))}</b></span>` : "");
const nm = (id) => mem(id)?.name || "Nadie";
const av = (id) => { const m = mem(id); return m ? `<span class="av" style="--c:${esc(m.color)}" title="${esc(m.name)}">${esc((m.name || "?")[0].toUpperCase())}</span>` : ""; };
const avs = (ids) => (ids || []).map(av).join("") + " ";
const nameList = (ids) => { const a = (ids || []).filter(mem).map(nm); return a.length === S.members.length && a.length > 1 ? "toda la familia" : a.join(", ") || "nadie"; };
const times = (m) => String(m.times || "").split(",").map((s) => s.trim()).filter((s) => /^\d{1,2}:\d{2}$/.test(s));
const medOn = (m) => (m.days || []).includes(dow()) && (!m.until || today() <= m.until);
// Avisos de una actividad: a quien lleva (antes del inicio), a quien recoge (antes del fin) y a otros.
function evAlerts(e) {
  const a = LEAD, out = [];
  if (!avisa(e) || !e.time) return out;
  const kids = (e.who || []).filter(mem).map(nm).join(", "), k = kids ? ` (${kids})` : "";
  const hoy = today(), r = quien(e, hoy, "resp"), p = quien(e, hoy, "pick");
  if (r) out.push({ at: toMin(e.time) - a, t: e.time, label: `Llevar: ${e.title}${k}`, sub: e.place || "", to: [r] });
  if (p && e.end) out.push({ at: toMin(e.end) - a, t: e.end, label: `Recoger: ${e.title}${k}`, sub: e.place || "", to: [p] });
  const others = (e.notify || []).filter((x) => x !== e.resp);
  if (others.length) out.push({ at: toMin(e.time) - a, t: e.time, label: e.title, sub: e.resp ? "Lleva: " + nm(e.resp) : "", to: others });
  return out;
}
const evToday = (e) => (e.date ? e.date === today() : (e.days || []).includes(dow()));
const taskDone = (t) => (t.days?.length ? !!t.done?.[today()] : !!Object.keys(t.done || {}).length);
const taskToday = (t) => (t.days?.length ? t.days.includes(dow()) : !taskDone(t) && (!t.date || t.date <= today()));
const logKey = (medId, t) => `${medId}_${today()}_${t.replace(":", "")}`;
const daysTxt = (d) => (d?.length === 7 ? "Cada día" : ORDER.filter((x) => d?.includes(x)).map((x) => DS[x]).join(" "));

/* ---------- Arranque y sesión ---------- */
onAuthStateChanged(auth, async (user) => {
  if (!user) { try { await signInAnonymously(auth); } catch (e) { showFatal("No se pudo iniciar sesión. Revisa que el acceso anónimo esté activado en Firebase Authentication."); } return; }
  S.user = user; S.uid = user.uid;
  unsubUser?.();
  unsubUser = onSnapshot(doc(db, "users", user.uid), { includeMetadataChanges: true }, (snap) => {
    // Cambios aún sin confirmar por el servidor (p. ej. justo al crear o unirse a un grupo):
    // se espera a la confirmación, porque hasta entonces las reglas no dejan leer el grupo.
    if (snap.metadata.hasPendingWrites && S.U) return;
    S.U = snap.exists() ? snap.data() : {};
    const fams = S.U.families || [];
    const want = fams.includes(S.U.current) ? S.U.current : fams[0] || null;
    if (want !== S.fid) openFamily(want);
    else if (!want) { S.ready = true; render(); }
  }, (e) => showFatal("Error al cargar tu cuenta: " + e.code));
  refreshPushToken();
});

function showFatal(msg) { $("#view").innerHTML = `<div class="empty" style="margin-top:40px">${esc(msg)}</div>`; }

function openFamily(fid) {
  unsubs.forEach((u) => u()); unsubs = [];
  Object.assign(S, { propios: [], shopAlarm: undefined, shopPlanOk: false, propiosOk: false, shopPlan: null, fid, fam: null, members: [], events: [], tasks: [], shop: [], meds: [], notes: [], contacts: [], log: {}, notices: [], ready: !fid });
  if (!fid) return render();
  const map = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }));
  let avisado = false;
  const lost = async (e) => {
    if (e.code !== "permission-denied" || avisado) return;
    avisado = true;
    // Puede ser un instante de desfase al crear o unirse: se comprueba otra vez antes de dar por perdido el grupo.
    await new Promise((r) => setTimeout(r, 3000));
    if (S.fid !== fid) return;
    try { await getDoc(doc(db, "families", fid, "members", S.uid)); openFamily(fid); }
    catch (x) {
      if (x.code !== "permission-denied") return;
      // De verdad ya no estás en el grupo (te han quitado o se ha borrado)
      await run(setDoc(doc(db, "users", S.uid), { families: arrayRemove(fid), current: null }, { merge: true }));
    }
  };
  unsubs.push(onSnapshot(doc(db, "families", fid), (s) => { S.fam = s.exists() ? { id: s.id, ...s.data() } : null; S.ready = true; schedule(); }, lost));
  unsubs.push(onSnapshot(fcol("members"), (s) => { S.members = map(s).sort((a, b) => ms(a.joinedAt) - ms(b.joinedAt)); schedule(); }, lost));
  COLS.forEach((c) => unsubs.push(onSnapshot(fcol(c), (s) => { S[c] = map(s); schedule(); }, () => {})));
  const weekAgo = (() => { const d = new Date(); d.setDate(d.getDate() - 7); return ymd(d); })();
  unsubs.push(onSnapshot(query(fcol("log"), where("date", ">=", weekAgo)), (s) => { S.log = Object.fromEntries(s.docs.map((d) => [d.id, d.data()])); schedule(); }, () => {}));
  unsubs.push(onSnapshot(fdoc("settings", "shop"), (s) => { S.shopPlan = s.exists() ? s.data() : null; S.shopPlanOk = true; schedule(); syncShopAlarm(); }, () => {}));
  unsubs.push(onSnapshot(fcol("festivos"), (s) => { S.propios = s.docs.map((d) => ({ id: d.id, ...d.data() })); S.propiosOk = true; schedule(); syncShopAlarm(); }, () => {}));
  unsubs.push(onSnapshot(fdoc("alarms", "settings_shop"), (s) => { S.shopAlarm = s.exists() ? s.data() : null; syncShopAlarm(); }, () => {}));
  unsubs.push(onSnapshot(query(fcol("notices"), orderBy("at", "desc"), limit(15)), (s) => { S.notices = map(s); schedule(); }, () => {}));
}
let raf = 0;
function schedule() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (!cur) render(); }); }

/* ---------- Avisos: se guardan junto a cada cosa en families/{fid}/alarms ---------- */
const namesMap = () => Object.fromEntries(S.members.map((m) => [m.id, m.name]));
/** Añade al lote el documento de avisos de un elemento (o lo borra si ya no tiene avisos). */
function alarmOps(b, coll, id, data) {
  const ref = fdoc("alarms", `${coll}_${id}`);
  const slots = data ? (coll === "settings" ? shopPlanSlots(data) : buildSlots(coll, data, namesMap())) : [];
  const a = alarmDoc(`${coll}/${id}`, zona(S.fam?.tz), slots, (data && data.skip) || [], coll === "events" && data ? cambiosDe(data, today()) : {});
  if (a) b.set(ref, a); else b.delete(ref);
}
const ALARM_COLS = ["events", "tasks", "meds"];

/* ---------- «No puedo» / «Voy yo»: cambios de un solo día en quién lleva o recoge ----------
 * Se guardan en la propia actividad: turnos["AAAA-MM-DD_resp" | "..._pick"] = { de, a, por, at }
 *   de: a quién le tocaba · a: quién lo hace ese día (null = falta alguien) · por: quién hizo el cambio.
 * Solo afecta a ese día; las demás semanas siguen igual. */
const ROLES = { resp: ["lleva", "llevar", "lleve", "llevará", "llevas"], pick: ["recoge", "recoger", "recoja", "recogerá", "recoges"] };
const tkey = (f, rol) => `${f}_${rol}`;
const turno = (e, f, rol) => (f ? e.turnos?.[tkey(f, rol)] : null) || null;
/** Quién lleva/recoge de verdad ese día (null si falta alguien). */
const quien = (e, f, rol) => { const t = turno(e, f, rol); return t ? t.a || null : e[rol] || null; };
const falta = (e, f, rol) => { const t = turno(e, f, rol); return !!t && !t.a; };
const adulto = (m) => m && !m.virtual && m.adulto !== false;
const soyAdulto = () => adulto(me());
const paraQuien = (e) => (e.who || []).filter(mem).map(nm).join(" y ");
const ocurre = (e, f) => (e.date ? e.date === f : (e.days || []).includes(dowDe(f))) && !(e.skip || []).includes(f);
const cuandoTxt = (f) => (f === today() ? "hoy" : f === addDays(today(), 1) ? "mañana" : "el " + fechaLarga(f));
const horaRol = (e, rol) => (rol === "pick" ? e.end || e.time : e.time);
/** «Falta quien recoja a Lucía» (o la actividad si no es para nadie en concreto). */
const faltaTxt = (e, rol) => { const k = paraQuien(e); return k ? `Falta quien ${ROLES[rol][2]} a ${k}` : `Falta quien ${ROLES[rol][2]} · ${e.title}`; };
/** Actividades de los próximos 7 días en las que falta alguien. */
function faltasProximas() {
  const out = [];
  for (let i = 0; i <= 7; i++) {
    const f = addDays(today(), i);
    for (const e of S.events) if (ocurre(e, f)) for (const rol of ["resp", "pick"]) if (falta(e, f, rol)) out.push({ e, f, rol });
  }
  return out;
}
/** Botones de una actividad un día concreto. */
function turnoBtns(e, f) {
  if (!f || f < today()) return "";
  const out = [];
  for (const rol of ["resp", "pick"]) {
    if (rol === "pick" && !e.pick && !turno(e, f, "pick")) continue;
    const t = turno(e, f, rol), q = quien(e, f, rol), V = ROLES[rol];
    if (t && !t.a) {
      if (soyAdulto()) out.push(`<button class="btn sm" data-voy="${esc(e.id)}|${f}|${rol}">Voy yo a ${V[1]}</button>`);
      if (t.de === S.uid) out.push(`<button class="btn ghost sm" data-deshacer="${esc(e.id)}|${f}|${rol}">Al final puedo ${V[1]}</button>`);
    } else if (q === S.uid) {
      out.push(t && t.de !== S.uid
        ? `<button class="btn ghost sm" data-deshacer="${esc(e.id)}|${f}|${rol}">Ya no puedo ${V[1]}</button>`
        : `<button class="btn ghost sm" data-nopuedo="${esc(e.id)}|${f}|${rol}">No puedo ${V[1]}</button>`);
    }
  }
  return out.length ? `<div class="turnos">${out.join("")}</div>` : "";
}
/** Avisos a los demás adultos (salen en la siguiente ronda de avisos, en unos minutos). */
function avisoTurnoOps(tx, texto) {
  const to = S.members.filter((m) => adulto(m) && m.id !== S.uid).map((m) => m.id);
  if (to.length) tx.set(doc(fcol("notices")), { text: texto, to, by: S.uid, at: serverTimestamp(), enviado: false });
}
/** Cambia el turno de un día con una transacción: si dos personas pulsan a la vez, se lo queda la primera. */
async function cambiarTurno(accion, id, f, rol) {
  const ref = fdoc("events", id), V = ROLES[rol];
  try {
    const msg = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error("Esta actividad ya no existe.");
      const e = { id, ...snap.data() };
      const t = turno(e, f, rol), k = tkey(f, rol), quienTxt = paraQuien(e) ? ` a ${paraQuien(e)}` : "";
      const donde = `${e.title}, ${cuandoTxt(f)} a las ${horaRol(e, rol)}`;
      let nuevo;
      if (accion === "nopuedo") {
        if (quien(e, f, rol) !== S.uid) throw new Error("Ya no te toca: alguien lo ha cambiado. Mira cómo ha quedado.");
        nuevo = { de: e[rol] || S.uid, a: null, por: S.uid, at: Date.now() };
        avisoTurnoOps(tx, `${me().name} no puede ${V[1]}${quienTxt} (${donde}). ¿Alguien puede? Entra en Nido y pulsa «Voy yo».`);
      } else if (accion === "voy") {
        if (!t || t.a) throw new Error(t && t.a ? `Ya lo ha cogido ${nm(t.a)}.` : `Ya no falta nadie: ${V[0]} ${nm(quien(e, f, rol))}.`);
        nuevo = { ...t, a: S.uid, por: S.uid, at: Date.now() };
        avisoTurnoOps(tx, `${me().name} ${V[3]}${quienTxt} (${donde}).`);
      } else if (accion === "deshacer") {
        if (t && !t.a && t.de === S.uid) { nuevo = null; avisoTurnoOps(tx, `Al final ${me().name} sí puede ${V[1]}${quienTxt} (${donde}). Ya no hace falta nadie.`); }
        else if (t && t.a === S.uid && t.de !== S.uid) { nuevo = { ...t, a: null, por: S.uid, at: Date.now() }; avisoTurnoOps(tx, `${me().name} al final no puede ${V[1]}${quienTxt} (${donde}). ¿Alguien puede? Entra en Nido y pulsa «Voy yo».`); }
        else throw new Error("Esto ya ha cambiado. Mira cómo ha quedado.");
      }
      const turnos = { ...(e.turnos || {}) };
      if (nuevo) turnos[k] = nuevo; else delete turnos[k];
      // limpia cambios de días pasados
      for (const x of Object.keys(turnos)) if (x.slice(0, 10) < addDays(today(), -7)) delete turnos[x];
      tx.update(ref, { turnos });
      const a = alarmDoc(`events/${id}`, zona(S.fam?.tz), buildSlots("events", e, namesMap()), e.skip || [], cambiosDe({ turnos }, today()));
      const ar = fdoc("alarms", `events_${id}`);
      if (a) tx.set(ar, a); else tx.delete(ar);
      if (accion === "nopuedo") return "Avisado: los demás verán que falta alguien.";
      if (accion === "voy") return `Apuntado: ${cuandoTxt(f)} ${V[4]} tú. Te llegará el aviso.`;
      return nuevo ? "Vuelve a faltar alguien: se ha avisado a los demás." : "Listo: queda como siempre.";
    });
    toast(msg);
  } catch (x) {
    console.error(x);
    toast(x.code === "unavailable" || x.code === "failed-precondition" ? "Sin conexión: no se ha podido cambiar. Inténtalo de nuevo." : x.message);
  }
}

/* ---------- Festivos ---------- */
const region = () => (S.fam && "region" in S.fam ? S.fam.region : "ES-CB");
const fe = (f) => festivoDe(f, region(), S.propios);
const esFestivo = (f) => { const x = fe(f); return x && x.tipo === "festivo" ? x : null; };
const plan = () => S.shopPlan || { days: [], time: "10:00" };
const esDiaCompra = (f, pl = plan()) => ((pl.days || []).includes(dowDe(f)) && !(pl.skip || []).includes(f)) || (pl.extra || []).includes(f);
const shopPlanSlots = (pl) => shopSlots(pl, { esFestivo, desde: today() });
const fechaLarga = (f) => { const [y, m, d] = f.split("-").map(Number); return DN[dowDe(f)].toLowerCase() + " " + d; };
/** Próximo día de compra (hoy + 7 días) que cae en festivo, si lo hay. */
const compraEnFestivo = () => { for (let i = 0; i <= 7; i++) { const f = addDays(today(), i); if (esDiaCompra(f) && esFestivo(f)) return f; } return null; };
/** Mantiene al día el aviso de la compra (incluye la víspera de festivos). Solo escribe si cambia. */
function syncShopAlarm() {
  if (!S.fid || !S.fam || !S.shopPlanOk || !S.propiosOk || S.shopAlarm === undefined) return;
  const a = S.shopPlan ? alarmDoc("settings/shop", zona(S.fam.tz), shopPlanSlots(S.shopPlan), S.shopPlan.skip || []) : null;
  const firma = (x) => (x ? JSON.stringify([x.keys, x.skip || [], x.slots.map((y) => y.body)]) : "");
  if (firma(a) === firma(S.shopAlarm)) return;
  const b = writeBatch(db); alarmOps(b, "settings", "shop", S.shopPlan); b.commit().catch(() => {});
}
const festivoBand = (f) => { const x = fe(f); return x ? `<div class="fest ${x.tipo}"><b>${x.tipo === "festivo" ? "FESTIVO" : "SIN COLE"}</b> · ${esc(x.name)}</div>` : ""; };
const avisoCompraFestivo = () => {
  const f = compraEnFestivo(); if (!f) return "";
  return `<div class="card warn"><b>Ojo: el ${esc(fechaLarga(f))} es festivo y es vuestro día de compra</b><div class="sub">${esc(esFestivo(f).name)}. Puede que las tiendas cierren.</div>
    <div style="margin-top:10px"><button class="btn sm" data-act="moveShop" data-f="${f}">Cambiar el día de la compra</button></div></div>`;
};

/* ---------- Crear / unirse ---------- */
async function createFamily(famName, name, color, people = []) {
  const fref = doc(collection(db, "families"));
  const code = genCode();
  const b = writeBatch(db);
  b.set(fref, { name: famName, code, createdBy: S.uid, createdAt: serverTimestamp(), tz: zona(Intl.DateTimeFormat().resolvedOptions().timeZone), region: "ES-CB" });
  b.set(doc(db, "families", fref.id, "members", S.uid), { name, color, role: "", admin: true, virtual: false, joinedAt: serverTimestamp() });
  b.set(doc(db, "invites", code), { familyId: fref.id, createdBy: S.uid });
  people.forEach((p) => addPersonOps(b, fref.id, p));
  b.set(doc(db, "users", S.uid), { families: arrayUnion(fref.id), current: fref.id }, { merge: true });
  await b.commit();
  draftPeople = [];
  tab = "familia";
  toast(people.length ? "¡Grupo creado! Manda a cada uno su enlace por WhatsApp." : "¡Grupo creado! Ahora invita a los tuyos.");
}
/** Alta de una persona creada por ti, con su propio código de invitación. */
function addPersonOps(b, fid, p) {
  const mref = doc(collection(db, "families", fid, "members"));
  const code = genCode();
  b.set(mref, { name: p.name, color: p.color, role: p.role || "", admin: false, virtual: true, code, joinedAt: serverTimestamp() });
  b.set(doc(db, "invites", code), { familyId: fid, memberId: mref.id, createdBy: S.uid, name: p.name, color: p.color, role: p.role || "" });
}
async function joinFamily(code, name, color) {
  code = code.trim().toUpperCase();
  const inv = await getDoc(doc(db, "invites", code));
  if (!inv.exists()) throw new Error("Ese código no existe o ya no es válido. Pide uno nuevo.");
  const fid = inv.data().familyId;
  if ((S.U?.families || []).includes(fid)) { await setDoc(doc(db, "users", S.uid), { current: fid }, { merge: true }); return; }
  if (inv.data().memberId) return claimMember(code, inv.data()); // código personal: entra como esa persona
  await setDoc(doc(db, "families", fid, "members", S.uid), { name, color, role: "", admin: false, virtual: false, joinCode: code, joinedAt: serverTimestamp() });
  await setDoc(doc(db, "users", S.uid), { families: arrayUnion(fid), current: fid }, { merge: true });
  tab = "hoy";
  toast("¡Ya estás dentro!");
}
// Entrar ocupando el hueco de una persona que ya creó el administrador (su agenda, tareas… pasan a ser suyas).
// Lo hace la propia app; las reglas de Firestore comprueban que el código personal es de ese hueco.
async function claimMember(code, inv) {
  const { familyId: fid, memberId: mid, name, color, role } = inv;
  const b = writeBatch(db);
  b.set(doc(db, "families", fid, "members", S.uid), { name: name || "Yo", color: color || COLORS[0], role: role || "", admin: false, virtual: false, joinCode: code, claimedFrom: mid, joinedAt: serverTimestamp() });
  b.delete(doc(db, "families", fid, "members", mid));
  b.delete(doc(db, "invites", code));
  b.set(doc(db, "users", S.uid), { families: arrayUnion(fid), current: fid }, { merge: true });
  try { await b.commit(); }
  catch (x) { throw new Error("Este enlace ya se usó o caducó. Pide uno nuevo."); }
  pendingClaim = null; lsSet("nido.claim", "");
  // Todo lo que estaba a nombre de esa persona pasa a tu cuenta (y se recalculan sus avisos)
  const names = Object.fromEntries((await getDocs(collection(db, "families", fid, "members"))).docs.map((m) => [m.id, m.get("name")]));
  const tz = zona((await getDoc(doc(db, "families", fid))).get("tz"));
  let bt = writeBatch(db), n = 0;
  const flush = async () => { if (n) { await bt.commit(); bt = writeBatch(db); n = 0; } };
  for (const col of ["events", "tasks", "meds", "shop", "notes", "contacts", "log", "notices"]) {
    for (const d of (await getDocs(collection(db, "families", fid, col))).docs) {
      const patch = replaceRefs(d.data(), mid, S.uid);
      if (!Object.keys(patch).length) continue;
      bt.update(d.ref, patch); n++;
      if (ALARM_COLS.includes(col)) {
        const a = alarmDoc(`${col}/${d.id}`, tz, buildSlots(col, { ...d.data(), ...patch }, names));
        const r = doc(db, "families", fid, "alarms", `${col}_${d.id}`);
        if (a) bt.set(r, a); else bt.delete(r);
        n++;
      }
      if (n > 400) await flush();
    }
  }
  await flush();
  tab = "hoy";
  toast("¡Ya estás dentro!");
}
function clearJoin() { pendingJoin = null; pendingClaim = null; welcomeMode = false; lsSet("nido.join", ""); lsSet("nido.claim", ""); }
const personalLink = (x) => `${location.origin}/unirse/${x.code || S.fam.code}?n=${encodeURIComponent(x.name)}`;
const personalText = (x) => `¡Hola ${x.name}! Te he apuntado en «${S.fam.name}» en Nido, donde tenemos la agenda, las tareas, la compra y los avisos de casa. Entra con este enlace: ${personalLink(x)}`;
const wa = (txt) => "https://wa.me/?text=" + encodeURIComponent(txt);

/* ---------- Notificaciones push (Web Push, como Santoña) ----------
 * La clave pública VAPID está en info/vapid (la crea el envío automático). Cada móvil guarda su
 * dirección de entrega en users/{uid}/subs/{huella}; solo su dueño puede leerla o borrarla. */
const pushPosible = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const b64aBytes = (t) => { const p = "=".repeat((4 - (t.length % 4)) % 4); const r = atob((t + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };
const huella = async (txt) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(txt)))].map((x) => x.toString(16).padStart(2, "0")).join("");
async function swReg() { return navigator.serviceWorker?.register("/sw.js"); }
async function suscribir() {
  const reg = await navigator.serviceWorker.ready;
  const clave = (await getDoc(doc(db, "info", "vapid"))).get("publica");
  if (!clave) throw new Error("Aún no hay clave de avisos: publica la web una vez desde GitHub.");
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64aBytes(clave) });
  const j = sub.toJSON();
  await setDoc(doc(db, "users", S.uid, "subs", await huella(j.endpoint)), { endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth }, alta: serverTimestamp() });
  lsSet("nido.push", "1");
}
async function enablePush() {
  if (!pushPosible()) {
    if (isIOS && !standalone) return openSheet("ios");
    return toast("Este navegador no permite avisos. Prueba con Chrome o instala la app.");
  }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return toast("Has bloqueado los avisos. Actívalos en los ajustes del móvil para Nido.");
  try { await suscribir(); toast("Avisos activados en este móvil."); render(); }
  catch (e) { console.error(e); toast("No se pudieron activar los avisos (" + (e.code || e.message) + ")"); }
}
async function refreshPushToken() {
  if (pushPosible() && Notification.permission === "granted") suscribir().catch(() => {});
}
const pushOn = () => window.Notification?.permission === "granted" && lsGet("nido.push") === "1";

/* ---------- Instalar ---------- */
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; schedule(); });
addEventListener("appinstalled", () => { installEvt = null; toast("Nido instalada en tu pantalla de inicio."); });
if ("serviceWorker" in navigator) swReg().catch(() => {});
addEventListener("online", () => ($("#offline").hidden = true));
addEventListener("offline", () => ($("#offline").hidden = false));

/* ---------- Avisos obligatorios al empezar ----------
 * Ningún sistema (Android 13+, iPhone) deja a una app activar notificaciones sin que la persona
 * pulse "Permitir" una vez. Por eso es un paso obligatorio nada más entrar, no un ajuste escondido. */
function pushGate() {
  if (lsGet("nido.pushDone") === "1") return false;
  if (!("Notification" in window)) return isIOS && !standalone; // iPhone en Safari: primero hay que instalarla
  return Notification.permission === "default";
}
// En iPhone, Safari y la app de la pantalla de inicio no comparten datos: hay que instalarla ANTES de crear o unirse.
function viewIOSFirst() {
  return `<div class="welcome"><div class="hello"><div class="logo"></div><h1>${pendingClaim?.n ? "Hola, " + esc(pendingClaim.n) : "Nido"}</h1><div>Primero añade Nido a tu pantalla de inicio: así funciona como una app y te llegan los avisos.</div></div>
    <div class="card"><ol class="steps"><li>Pulsa <b>Compartir</b> (el cuadrado con la flecha hacia arriba).</li><li>Elige <b>Añadir a pantalla de inicio</b> y pulsa <b>Añadir</b>.</li><li>Abre <b>Nido</b> desde el icono nuevo.</li>${pendingJoin ? `<li>Pulsa <b>Unirme</b> y escribe este código:<br><code class="code" style="color:var(--coralD)">${esc(pendingJoin)}</code></li>` : ""}</ol></div>
    <p class="sub">Necesitas iOS 16.4 o posterior.</p></div>`;
}
function viewPushGate() {
  const ios = isIOS && !standalone;
  return `<div class="hero" style="margin-top:8px"><div class="big">${ios ? "Instala Nido para recibir los avisos" : "Activa los avisos"}</div>
    <div class="sub" style="opacity:.9">Nido sirve para recordaros las cosas a tiempo: la recogida del cole, el fútbol, las medicinas. Sin avisos no puede hacer su trabajo.</div>
    ${ios ? `<ol class="steps"><li>Pulsa <b>Compartir</b> (el cuadrado con la flecha) abajo en Safari.</li><li>Elige <b>Añadir a pantalla de inicio</b>.</li><li>Abre Nido desde el icono nuevo.</li></ol>`
      : `<div style="margin-top:16px"><button class="btn" data-act="gate" style="width:100%;min-height:52px;font-size:17px">Activar avisos</button></div>`}</div>
    <p class="sub">${ios ? "En iPhone los avisos solo funcionan con la app en la pantalla de inicio." : "Tu móvil preguntará si permites las notificaciones: pulsa «Permitir». Si algún día quieres silenciarlas, se hace desde los ajustes del móvil, como con cualquier app."}</p>`;
}
const pushBlocked = () => "Notification" in window && Notification.permission === "denied";

/* ---------- Pintar ---------- */
function render() {
  const inFam = !!(S.fid && S.fam && me());
  $("#hdr").hidden = $("#nav").hidden = !inFam;
  $("#fab").hidden = !inFam || !FAB[tab] || (tab === "compra" && S.shop.some((x) => x.done));
  $("#offline").hidden = navigator.onLine;
  if (!S.uid || !S.ready) return;
  if (isIOS && !standalone && !S.fid) { $("#view").innerHTML = viewIOSFirst(); return; }
  if (welcomeMode || (pendingJoin && !(inFam && S.fam.code === pendingJoin))) { $("#view").innerHTML = viewWelcome(welcomeMode || "join"); drawPeople(); return; }
  if (!S.fid) { $("#view").innerHTML = viewWelcome("create"); drawPeople(); return; }
  if (!inFam) return ($("#view").innerHTML = `<div class="splash"><div class="logo"></div><p>Abriendo tu familia…</p></div>`);
  const m = me();
  $("#fam").innerHTML = esc(S.fam.name) + ` <span aria-hidden="true" style="font-size:18px">▾</span><small>${DN[dow()]} ${new Date().getDate()} · ${S.members.length} en el grupo</small>`;
  $("#tabs").innerHTML = TABS.map(([k, l]) => `<button data-tab="${k}" aria-current="${k === tab}">${TABIC[k]}<span>${l}</span></button>`).join("");
  const keep = document.activeElement?.id === "qname" ? $("#qname").value : null;
  if (pushGate()) { $("#view").innerHTML = viewPushGate(); $("#nav").hidden = true; $("#fab").hidden = true; return; }
  $("#view").innerHTML = V[tab]();
  if (keep !== null && $("#qname")) { $("#qname").value = keep; $("#qname").focus(); }
  if (pendingAviso) { const d = pendingAviso; pendingAviso = null; openAviso(d); }
}

function viewWelcome(mode) {
  const colorPills = (n, sel = 0) => `<div class="pills">${COLORS.map((c, i) => `<label><input type="radio" name="${n}" value="${c}"${i === sel ? " checked" : ""}><span style="background:${c};border-color:${c};color:#fff">●</span></label>`).join("")}</div>`;
  const back = S.fid ? '<button type="button" class="btn ghost" id="noJoin">Volver</button>' : "";
  const claim = pendingClaim && pendingClaim.n ? pendingClaim : null;
  const joinForm = claim
    ? `<form id="fJoin"><h2>Te han invitado como ${esc(claim.n)}</h2><p class="sub">Entra y verás tu agenda, tus tareas y tus avisos.</p>
      <input type="hidden" name="code" value="${esc(pendingJoin || "")}"><input type="hidden" name="name" value="${esc(claim.n)}">
      <div class="acts"><button type="button" class="btn ghost" id="notMe">No soy ${esc(claim.n)}</button><button class="btn">Entrar como ${esc(claim.n)}</button></div></form>`
    : `<form id="fJoin"><h2>Unirme a un grupo</h2><p class="sub">Escribe el código que te han enviado.</p>
      <div class="f"><span>Código</span><input name="code" value="${esc(pendingJoin || "")}" autocapitalize="characters" maxlength="10" required></div>
      <div class="f"><span>Tu nombre</span><input name="name" maxlength="40" placeholder="Lucía, Mamá, Abuelo…" required></div>
      <div class="f"><span>Tu color</span>${colorPills("color")}</div>
      <div class="acts">${back || "<span></span>"}<button class="btn">Unirme</button></div></form>`;
  const createForm = `<form id="fCreate"><h2>${S.fid ? "Crear otro grupo" : "Crea tu grupo"}</h2><p class="sub">Tú creas a cada persona y luego le mandas su enlace por WhatsApp.</p>
    <div class="f"><span>Nombre del grupo</span><input name="fam" maxlength="40" placeholder="Familia García, Casa de la abuela, Pádel…" required></div>
    <div class="f"><span>Tu nombre</span><input name="name" maxlength="40" placeholder="Papá" required></div>
    <div class="f"><span>Tu color</span>${colorPills("color")}</div>
    <div class="f"><span>¿Quién más está en el grupo?</span>
      <div class="quick"><input id="pName" maxlength="40" placeholder="Mamá, Germán, Lucía…" enterkeyhint="done"><input id="pRole" maxlength="30" placeholder="Rol (opcional)"><button type="button" class="btn dark" id="addPerson">Añadir</button></div>
      <div id="people"></div>
      <span class="hint">Puedes añadir a más gente después, también a quien no tenga móvil.</span></div>
    <div class="acts">${back || "<span></span>"}<button class="btn">Crear grupo</button></div></form>`;
  return `<div class="welcome">${S.fid ? "" : `<div class="hello"><div class="logo"></div><h1>Nido</h1><div>Agenda, tareas, compra, medicamentos y avisos para toda la familia, en el móvil de cada uno.</div></div>`}
    ${mode === "join" ? joinForm + (claim ? "" : createForm) : createForm + joinForm}
    ${S.user?.isAnonymous && !S.fid ? `<p class="sub" style="text-align:center">¿Ya usabas Nido en otro móvil? <button class="btn ghost sm" id="googleIn">Entrar con Google</button></p>` : ""}</div>`;
}
function drawPeople() {
  const box = $("#people"); if (!box) return;
  box.innerHTML = draftPeople.map((p, i) => `<div class="card row" style="margin:6px 0;padding:8px 12px"><span class="av" style="--c:${esc(p.color)}">${esc(p.name[0].toUpperCase())}</span><div class="grow" style="margin-left:8px"><b>${esc(p.name)}</b> <span class="sub">${esc(p.role)}</span></div><button type="button" class="btn ghost sm" data-rmp="${i}" aria-label="Quitar">Quitar</button></div>`).join("");
}
function addDraftPerson() {
  const n = $("#pName"), r = $("#pRole"); const name = n.value.trim(); if (!name) return n.focus();
  draftPeople.push({ name, role: r.value.trim(), color: COLORS[(draftPeople.length + 1) % COLORS.length] });
  n.value = ""; r.value = ""; drawPeople(); n.focus();
}

function evRow(e, f = null) {
  const c = CATS[e.cat] || CATS.otro;
  const skipped = f && (e.skip || []).includes(f);
  const skipBtn = f && fe(f) ? `<div style="margin-top:8px">${skipped ? `<b class="sub">No se hace este día</b> <button class="btn ghost sm" data-skip="${esc(e.id)}|${f}">Deshacer</button>` : `<button class="btn ghost sm" data-skip="${esc(e.id)}|${f}">No se hace este día</button>`}</div>` : "";
  const hueco = f && (falta(e, f, "resp") || falta(e, f, "pick"));
  const rolTxt = (rol) => {
    if (!(e[rol] || turno(e, f, rol))) return "";
    const V = ROLES[rol], t = turno(e, f, rol);
    if (t && !t.a) return `${V[0][0].toUpperCase() + V[0].slice(1)} <b class="faltatxt">falta alguien</b> `;
    return `${V[0][0].toUpperCase() + V[0].slice(1)} ${pp(quien(e, f, rol))}${t ? '<span class="cambio">solo este día</span> ' : ""}`;
  };
  return `<div class="card row${skipped ? " skipped" : ""}${hueco ? " hueco" : ""}" data-edit="event" data-id="${esc(e.id)}" role="button" tabindex="0"><div class="t">${esc(e.time)}</div>
  <div class="grow"><b>${esc(e.title)}</b> <span class="tag" style="--c:${c[1]}">${c[0]}</span>
  <div class="sub">${[e.date ? fdate(e.date) : "", e.end ? "Hasta las " + esc(e.end) : "", e.place ? esc(e.place) : ""].filter(Boolean).join(" · ")}</div>
  <div class="roles">${(e.who || []).filter(mem).length ? "Para " + (e.who || []).filter(mem).map(pp).join("") : ""}${rolTxt("resp")}${rolTxt("pick")}</div>
  ${(() => { const r = f ? quien(e, f, "resp") : e.resp, p = f ? quien(e, f, "pick") : e.pick;
    const a = [r && nm(r) + " (lleva)", p && nm(p) + " (recoge)", ...(e.notify || []).filter((x) => x !== e.resp && x !== e.pick).map(nm)].filter(Boolean);
    return avisa(e) && a.length ? `<div class="sub">Aviso 30 min antes a ${esc(a.join(", "))}</div>` : ""; })()}${skipped ? "" : turnoBtns(e, f)}${skipBtn}</div></div>`;
}
function medRow(m, t) {
  const k = logKey(m.id, t), on = !!S.log[k];
  return `<div class="card row ${on ? "done" : ""}"><button class="chk ${on ? "on" : ""}" data-take="${esc(m.id)}|${esc(t)}" aria-label="Marcar toma">${on ? TICK : ""}</button>
  <div class="t">${esc(t)}</div><div class="grow"><b>${esc(m.name)}</b><div class="sub">${av(m.person)} ${esc(nm(m.person))} · ${esc(m.dose)}${on ? " · la marcó " + esc(nm(S.log[k].by)) : ""}</div></div></div>`;
}
function taskRow(t) {
  const d = taskDone(t);
  const when = t.days?.length ? daysTxt(t.days) : t.date ? "Para el " + fdate(t.date) : "Una vez";
  return `<div class="card row ${d ? "done" : ""}"><button class="chk ${d ? "on" : ""}" data-task="${esc(t.id)}" aria-label="Hecha">${d ? TICK : ""}</button>
  <div class="grow" data-edit="task" data-id="${esc(t.id)}" role="button" tabindex="0"><b>${esc(t.title)}</b>
  <div class="sub">${av(t.who)} ${esc(nm(t.who))} · ${esc(when)}${t.time ? " · " + esc(t.time) : ""}</div></div></div>`;
}
function planCard() {
  const pl = S.shopPlan || { days: [], time: "10:00" };
  const cambios = (pl.extra || []).filter((f) => f >= today());
  return `${avisoCompraFestivo()}<div class="card"><div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><b>Día de la compra <span class="sub">(opcional)</span></b><input type="time" id="spTime" value="${esc(pl.time || "10:00")}" style="width:auto" aria-label="Hora del aviso"></div>
    <div class="pills" style="margin-top:8px">${ORDER.map((d) => `<label><input type="checkbox" class="spDay" value="${d}"${(pl.days || []).includes(d) ? " checked" : ""}><span>${DS[d]}</span></label>`).join("")}</div>
    <div class="sub" style="margin-top:6px">${(pl.days || []).length ? `Ese día os avisa a todos hacia las ${esc(pl.time || "10:00")} con lo que falta por comprar.` : "Elige el día o días en que soléis hacer la compra."}</div>
    ${cambios.length ? `<div class="sub" style="margin-top:6px">Esta vez también: ${cambios.map((f) => esc(fechaLarga(f))).join(", ")}.</div>` : ""}</div>`;
}
function noteRow(x) {
  return `<div class="card" data-edit="note" data-id="${esc(x.id)}" role="button" tabindex="0">${x.pinned ? '<span class="tag" style="--c:#e0a100">Fijada</span> ' : ""}<span style="white-space:pre-wrap">${esc(x.text)}</span>
  <div class="sub">${av(x.by)} ${esc(nm(x.by))} · ${new Date(ms(x.at) || Date.now()).toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" })}</div></div>`;
}

const V = {
  hoy() {
    const n = nowMin(), uid = S.uid;
    const alerts = [];
    S.events.filter((e) => evToday(e) && !(e.skip || []).includes(today())).forEach((e) => evAlerts(e).forEach((x) => x.to.includes(uid) && alerts.push(x)));
    S.meds.filter((m) => medOn(m) && avisa(m)).forEach((m) => (m.notify || []).includes(uid) && times(m).forEach((t) => alerts.push({ at: toMin(t) - LEAD, t, label: m.name, sub: nm(m.person) })));
    S.tasks.filter((t) => t.time && avisa(t) && taskToday(t) && !taskDone(t) && t.who === uid).forEach((t) => alerts.push({ at: toMin(t.time) - LEAD, t: t.time, label: t.title, sub: "Tarea" }));
    const nx = alerts.filter((a) => a.at >= n).sort((a, b) => a.at - b.at)[0];
    const items = [];
    S.events.filter(evToday).forEach((e) => items.push({ t: e.time, h: evRow(e, today()) }));
    S.meds.filter(medOn).forEach((m) => times(m).forEach((t) => items.push({ t, h: medRow(m, t) })));
    items.sort((a, b) => toMin(a.t) - toMin(b.t));
    const tasks = S.tasks.filter(taskToday);
    const pins = S.notes.filter((x) => x.pinned);
    const dif = nx ? nx.at - n : 0;
    const recent = S.notices.filter((x) => Date.now() - ms(x.at) < 864e5 && ((x.to || []).includes(uid) || x.by === uid));
    return `${pushBlocked() ? `<div class="card"><b>Los avisos están bloqueados en este móvil</b><div class="sub">Sin ellos no te llegarán los recordatorios. Actívalos en Ajustes del móvil → Notificaciones → Nido (o en el candado de la barra del navegador).</div></div>` : ""}
    <div class="hero">${nx ? `<div>Tu próximo aviso</div><div class="big">${esc(fromMin(nx.at))} · ${esc(nx.label)}</div><div class="sub">Empieza a las ${esc(nx.t)}${nx.sub ? " · " + esc(nx.sub) : ""} · faltan ${dif < 60 ? dif + " min" : Math.floor(dif / 60) + " h " + (dif % 60) + " min"}</div>`
      : `<div>Hola, ${esc(me().name)}</div><div class="big">Hoy no te quedan avisos</div><div class="sub">Lo que se apunte con aviso para ti aparecerá aquí.</div>`}
      <div style="margin-top:14px"><button class="btn" data-act="notice">Avisar a la familia ahora</button></div></div>
    ${recent.length ? `<div class="sec"><h2>Mensajes de hoy</h2></div>` + recent.map((x) => `<div class="card notice">${av(x.by)} <b>${esc(nm(x.by))}</b>: ${esc(x.text)} <span class="sub">· ${new Date(ms(x.at)).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}</span></div>`).join("") : ""}
    ${faltasProximas().map(({ e, f, rol }) => { const t = turno(e, f, rol); return `<div class="card hueco"><b class="faltah">${esc(faltaTxt(e, rol))}</b><div class="sub">${esc(e.title)} · ${esc(cuandoTxt(f))} a las ${esc(horaRol(e, rol))}${t?.de ? " · " + esc(nm(t.de)) + " no puede" : ""}</div>${turnoBtns(e, f)}</div>`; }).join("")}
    ${festivoBand(today()) ? festivoBand(today()).replace("<b>", "<b>Hoy · ") : ""}
    ${avisoCompraFestivo()}
    ${esDiaCompra(today()) ? `<div class="card row" data-tab="compra" role="button" tabindex="0" style="cursor:pointer"><div class="grow"><b>Hoy toca hacer la compra</b><div class="sub">${((n) => n + (n === 1 ? " producto" : " productos"))(S.shop.filter((x) => !x.done).length)} en la lista · aviso a las ${esc(S.shopPlan.time || "10:00")}</div></div><span class="btn sm">Ver lista</span></div>` : ""}
    <div class="sec"><h2>Hoy en casa</h2></div>
    ${items.map((i) => i.h).join("") || '<div class="empty">Nada en la agenda para hoy.</div>'}
    <div class="sec"><h2>Tareas de hoy</h2><span class="sub">${tasks.filter(taskDone).length} de ${tasks.length} hechas</span></div>
    ${tasks.map(taskRow).join("") || '<div class="empty">Sin tareas para hoy.</div>'}
    ${pins.length ? `<div class="sec"><h2>Notas fijadas</h2></div>` + pins.map(noteRow).join("") : ""}`;
  },
  agenda() {
    const show = (e) => !filt || e.who?.includes(filt) || e.resp === filt || e.pick === filt;
    const dias = [0, 1, 2, 3, 4, 5, 6].map((i) => { const dt = new Date(); dt.setDate(dt.getDate() + i); return { i, dt, d: dt.getDay(), f: ymd(dt) }; });
    const fin = dias[6].f;
    const dated = S.events.filter((e) => e.date && e.date > fin && show(e)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    return `<div class="sec"><h2>Próximos 7 días</h2><select id="filt" style="width:auto" aria-label="Filtrar"><option value="">Toda la familia</option>${S.members.map((m) => `<option value="${esc(m.id)}"${m.id === filt ? " selected" : ""}>${esc(m.name)}</option>`).join("")}</select></div>
    ${dias.map(({ i, dt, d, f }) => {
      // Empieza hoy y llega hasta el día antes del mismo día de la semana siguiente: las actividades semanales y las citas de ese día
      const ev = S.events.filter((e) => (e.date ? e.date === f : e.days?.includes(d)) && show(e)).sort((a, b) => toMin(a.time) - toMin(b.time));
      return `<div class="day ${i === 0 ? "now" : ""}"><h3>${DN[d]} ${dt.getDate()}${i === 0 ? " · hoy" : i === 1 ? " · mañana" : ""}</h3>${festivoBand(f)}${ev.map((e) => evRow(e, f)).join("") || '<div class="sub">Libre</div>'}</div>`;
    }).join("")}
    <div class="sec"><h2>Más adelante</h2></div>
    ${dated.map((e) => evRow(e, e.date)).join("") || '<div class="empty">Médico, excursiones, cumpleaños… Pulsa + y elige «Un solo día».</div>'}`;
  },
  tareas() {
    const wk = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - i); return ymd(d); });
    const pts = S.members.map((m) => ({ m, n: S.tasks.reduce((a, t) => a + Object.entries(t.done || {}).filter(([d, who]) => who === m.id && wk.includes(d)).length, 0) }));
    const max = Math.max(1, ...pts.map((p) => p.n));
    return `<div class="sec"><h2>Estrellas de la semana</h2><span class="sub">Tareas hechas en 7 días</span></div>
    ${pts.map((p) => `<div class="row" style="margin:8px 0">${av(p.m.id)}<span style="width:84px;margin-left:8px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.m.name)}</span><div class="bar grow"><i style="width:${(p.n / max) * 100}%"></i></div><b style="width:28px;text-align:right">${p.n}</b></div>`).join("")}
    ${S.members.map((m) => { const ts = S.tasks.filter((t) => t.who === m.id); return ts.length ? `<div class="sec"><h2>${esc(m.name)}</h2></div>` + ts.map(taskRow).join("") : ""; }).join("")}
    ${(() => { const ts = S.tasks.filter((t) => !mem(t.who)); return ts.length ? `<div class="sec"><h2>Sin asignar</h2></div>` + ts.map(taskRow).join("") : ""; })()}
    ${S.tasks.length ? "" : '<div class="empty">Aún no hay tareas. Pulsa + para crear la primera.</div>'}`;
  },
  compra() {
    const left = S.shop.filter((x) => !x.done).length;
    const cats = [...SHOPC, ...new Set(S.shop.map((x) => x.cat).filter((c) => !SHOPC.includes(c)))];
    const lastCat = lsGet("nido.shopcat") || SHOPC[0];
    return `<form class="quick card" id="qshop"><input name="name" id="qname" placeholder="Añadir producto…" aria-label="Producto" maxlength="60" enterkeyhint="send" required><select name="cat" id="qcat" aria-label="Sección">${SHOPC.map((c) => `<option${c === lastCat ? " selected" : ""}>${c}</option>`).join("")}</select><button class="btn">Añadir</button></form>
    ${planCard()}
    <div class="sec"><h2 style="white-space:nowrap">Lista · ${S.shop.length}</h2><span class="sub">Marca lo que ya tienes, de cualquier tienda</span></div>
    ${cats.map((c) => { const it = S.shop.filter((x) => x.cat === c).sort((a, b) => ms(a.at) - ms(b.at)); return it.length ? `<h3 style="margin:16px 0 4px;font-size:16px;color:var(--mute)">${esc(c)}</h3>` + it.map((x) => `<div class="card row ${x.done ? "done" : ""}"><button class="chk ${x.done ? "on" : ""}" data-shop="${esc(x.id)}" aria-label="Comprado">${x.done ? TICK : ""}</button><div class="grow" data-edit="shop" data-id="${esc(x.id)}" role="button" tabindex="0"><b>${esc(x.name)}</b> <span class="sub">${esc(x.qty)}</span><div class="sub">Lo apuntó ${esc(nm(x.by))}</div></div></div>`).join("") : ""; }).join("")}
    ${S.shop.length ? "" : '<div class="empty">La lista está vacía.</div>'}
    ${S.shop.length - left ? `<div class="cartbar"><b>${S.shop.length - left} marcado${S.shop.length - left > 1 ? "s" : ""}</b><button class="btn ghost sm" data-act="untick">Desmarcar</button><button class="btn" data-act="clrShop">Ya lo tengo, quitar</button></div><div style="height:70px"></div>` : ""}`;
  },
  salud() {
    return `<p class="sub">Medicamentos y tomas para que nadie se olvide. Sigue siempre la pauta del médico o de la receta.</p>
    ${S.meds.map((m) => `<div class="card"><div class="row" data-edit="med" data-id="${esc(m.id)}" role="button" tabindex="0">${av(m.person)}<div class="grow" style="margin-left:8px"><b>${esc(m.name)}</b> <span class="sub">para ${esc(nm(m.person))}</span>
      <div class="sub">${esc(m.dose)} · ${esc(times(m).join(", "))} · ${esc(daysTxt(m.days))}${m.until ? " · hasta " + fdate(m.until) : ""}</div>${avisa(m) && (m.notify || []).length ? `<div class="sub">Aviso 30 min antes a ${esc(nameList(m.notify))}</div>` : ""}</div></div>
      ${medOn(m) ? `<div class="pills" style="margin-top:10px">${times(m).map((t) => { const on = !!S.log[logKey(m.id, t)]; return `<button class="btn sm ${on ? "okb" : "ghost"}" data-take="${esc(m.id)}|${esc(t)}">${esc(t)} ${on ? "tomada" : "pendiente"}</button>`; }).join("")}</div>` : ""}</div>`).join("") || '<div class="empty">Sin medicamentos apuntados.</div>'}`;
  },
  notas() {
    const ns = [...S.notes].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || ms(b.at) - ms(a.at));
    return `<div class="sec"><h2>Tablón de la familia</h2></div>${ns.map(noteRow).join("") || '<div class="empty">Sin notas. Apunta lo especial de esta semana: excursiones, cumpleaños, recados…</div>'}`;
  },
  familia() {
    const link = `${location.origin}/unirse/${S.fam.code}`;
    const fams = S.U?.families || [];
    const m = me();
    return `<div class="hero"><div>Invita a tu familia</div><code class="code">${esc(S.fam.code)}</code><div class="sub" style="word-break:break-all">${esc(link)}</div>
      <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><a class="btn" style="text-decoration:none" href="https://wa.me/?text=${encodeURIComponent(inviteText())}" target="_blank" rel="noopener">Enviar por WhatsApp</a><button class="btn dark" style="background:var(--bg);color:var(--ink)" data-act="share">Compartir</button>
      ${isAdmin() ? '<button class="btn ghost sm" style="color:#fff" data-act="rotate">Cambiar código</button>' : ""}</div></div>
    <div class="sec"><h2>Miembros</h2><button class="btn ghost sm" data-new="member">Añadir persona</button></div>
    ${S.members.map((x) => `<div class="card row"><div class="row grow" data-edit="member" data-id="${esc(x.id)}" role="button" tabindex="0">${av(x.id)}<div class="grow" style="margin-left:8px"><b>${esc(x.name)}</b><div class="sub">${esc(x.role || "")}${x.virtual ? (x.role ? " · " : "") + "aún no ha entrado" : ""}${x.admin ? " · administra" : ""}</div></div></div>${x.id === S.uid ? '<span class="tag" style="--c:var(--ink);color:var(--bg)">Tú</span>' : x.virtual ? `<a class="btn sm" style="text-decoration:none" href="${esc(wa(personalText(x)))}" target="_blank" rel="noopener">Invitar</a>` : ""}</div>`).join("")}
    <p class="sub">Cada persona que aún no ha entrado tiene su enlace: al abrirlo entra directamente como ella, con su agenda y sus tareas. Si alguien no tiene móvil (un niño pequeño), no le mandes nada: sigue saliendo en la agenda y en las tareas para que los demás lo veáis.</p>
    <div class="sec"><h2>Contactos importantes</h2><button class="btn ghost sm" data-new="contact">Añadir</button></div>
    ${S.contacts.map((c) => `<div class="card row"><div class="grow" data-edit="contact" data-id="${esc(c.id)}" role="button" tabindex="0"><b>${esc(c.name)}</b><div class="sub">${esc(c.tag)}${c.phone ? " · " + esc(c.phone) : ""}</div></div>${c.phone ? `<a class="btn sm" style="text-decoration:none" href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}">Llamar</a>` : ""}</div>`).join("") || '<div class="empty">Colegio, pediatra, entrenador, vecina con llaves…</div>'}
`;
  },
};
const inviteText = () => `¡Únete a «${S.fam.name}» en Nido! Ahí tenemos la agenda, las tareas, la lista de la compra y los avisos de casa: ${location.origin}/unirse/${S.fam.code} (código ${S.fam.code})`;

/* ---------- Formularios ---------- */
const SPEC = {
  event: ["Actividad", "events", [["title", "text", "Nombre", "Fútbol, recoger del cole, dentista…"], ["cat", "sel", "Tipo", Object.entries(CATS).map(([k, v]) => [k, v[0]])], ["when", "when", "¿Cuándo?"], ["time", "time", "Hora de inicio"], ["end", "time", "Hora de fin", "Hace falta si alguien tiene que recogerle"], ["who", "multi", "¿Para quién es?", "Carlos, Lucía…"], ["resp", "member", "Quién lo lleva", "Le llega el aviso antes de la hora de inicio"], ["pick", "member", "Quién lo recoge", "Le llega el aviso antes de la hora de fin. Puede ser otra persona"], ["place", "text", "Lugar"], ["alert", "alert", "Avisar antes", "A quien lleva y a quien recoge"], ["notify", "multi", "Avisar también a (opcional)", "Les llega un aviso al empezar, por si quieren saberlo"]]],
  task: ["Tarea", "tasks", [["title", "text", "Tarea"], ["who", "member", "Responsable"], ["days", "days", "Se repite", "Déjalo vacío si es una sola vez"], ["date", "date", "Fecha, si es una vez"], ["time", "time", "Hora (opcional)", "Si pones hora, avisa al responsable"], ["alert", "alert", "Avisar antes"]]],
  shop: ["Producto", "shop", [["name", "text", "Producto"], ["qty", "text", "Cantidad"], ["cat", "sel", "Sección", SHOPC.map((c) => [c, c])]]],
  med: ["Medicamento", "meds", [["name", "text", "Medicamento"], ["dose", "text", "Dosis", "Tal como indique la receta o el médico"], ["person", "member", "Para quién"], ["times", "text", "Horas", "Separadas por comas, por ejemplo 08:00, 20:00"], ["days", "days", "Qué días"], ["until", "date", "Hasta (opcional)"], ["alert", "alert", "Avisar antes"], ["notify", "multi", "A quién avisar", "Si no marcas a nadie, no avisa."]]],
  note: ["Nota", "notes", [["text", "area", "Nota"], ["pinned", "check", "Fijar arriba (sale en Hoy)"]]],
  contact: ["Contacto", "contacts", [["name", "text", "Nombre"], ["tag", "text", "Qué es", "Pediatra, colegio, entrenador…"], ["phone", "text", "Teléfono"]]],
  member: ["Miembro", "members", [["name", "text", "Nombre"], ["role", "text", "Rol", "Madre, hijo, abuela, canguro…"], ["color", "color", "Color"], ["adulto", "check", "Puede llevar y recoger", "Recibe los «No puedo» de los demás y puede pulsar «Voy yo»"]]],
};
function field([k, type, label, a], v) {
  let h;
  const hint = typeof a === "string" ? `<span class="hint">${esc(a)}</span>` : "";
  if (type === "sel") h = `<select name="${k}">${a.map(([x, y]) => `<option value="${esc(x)}"${x === v ? " selected" : ""}>${esc(y)}</option>`).join("")}</select>`;
  else if (type === "member") h = `<select name="${k}"><option value="">Nadie</option>${S.members.map((m) => `<option value="${esc(m.id)}"${m.id === v ? " selected" : ""}>${esc(m.name)}</option>`).join("")}</select>`;
  else if (type === "multi") h = `<div class="pills">${S.members.map((m) => `<label><input type="checkbox" name="${k}" value="${esc(m.id)}"${(v || []).includes(m.id) ? " checked" : ""}><span>${esc(m.name)}${m.virtual ? " *" : ""}</span></label>`).join("")}</div>`;
  else if (type === "days") h = `<div class="pills">${ORDER.map((d) => `<label><input type="checkbox" name="${k}" value="${d}"${(v || []).includes(d) ? " checked" : ""}><span>${DS[d]}</span></label>`).join("")}</div>`;
  else if (type === "alert") h = `<select name="${k}">${[[LEAD, "30 minutos antes"], [-1, "No avisar"]].map(([x, y]) => `<option value="${x}"${(+v < 0 ? -1 : LEAD) === x ? " selected" : ""}>${y}</option>`).join("")}</select>`;
  else if (type === "when") {
    // v es la actividad entera: con fecha → un solo día; si no → se repite cada semana
    const dia = !!v.date;
    h = `<div class="pills"><label><input type="radio" name="whenMode" value="sem"${dia ? "" : " checked"}><span>Se repite cada semana</span></label><label><input type="radio" name="whenMode" value="dia"${dia ? " checked" : ""}><span>Un solo día</span></label></div>
      <div class="when-sem" style="margin-top:10px"${dia ? " hidden" : ""}><div class="pills">${ORDER.map((d) => `<label><input type="checkbox" name="days" value="${d}"${(v.days || []).includes(d) ? " checked" : ""}><span>${DS[d]}</span></label>`).join("")}</div></div>
      <div class="when-dia" style="margin-top:10px"${dia ? "" : " hidden"}><input type="date" name="date" value="${esc(v.date || "")}" aria-label="Fecha"><span class="hint">Dentista, excursión, cumpleaños… Sale en Hoy y en Agenda ese día, y avisa.</span></div>`;
  }
  else if (type === "area") h = `<textarea name="${k}" rows="4" maxlength="1000">${esc(v)}</textarea>`;
  else if (type === "check") h = `<div class="pills"><label><input type="checkbox" name="${k}"${v ? " checked" : ""}><span>Sí</span></label></div>`;
  else if (type === "color") h = `<div class="pills">${COLORS.map((c) => `<label><input type="radio" name="${k}" value="${c}"${c === v ? " checked" : ""}><span style="background:${c};border-color:${c};color:#fff">●</span></label>`).join("")}</div>`;
  else h = `<input type="${type}" name="${k}" value="${esc(v)}"${type === "text" ? ' maxlength="80"' : ""}>`;
  return `<div class="f"><span>${esc(label)}</span>${h}${type !== "sel" ? hint : ""}</div>`;
}
function openForm(kind, id) {
  const [title, coll, fields] = SPEC[kind];
  const it = id ? S[coll].find((x) => x.id === id) : null;
  const all = S.members.filter((m) => !m.virtual).map((m) => m.id);
  const def = { event: { cat: "extra", days: [dow()], time: "17:00", alert: LEAD, notify: [], resp: S.uid, pick: "" }, task: { who: S.uid, days: [], alert: LEAD }, shop: { cat: lsGet("nido.shopcat") || SHOPC[0] }, med: { days: ORDER, alert: LEAD, notify: [S.uid], times: "09:00" }, note: {}, contact: {}, member: { color: COLORS[S.members.length % COLORS.length] } }[kind];
  const v = kind === "member" ? { ...(it || def), adulto: (it || def).adulto !== false } : it || def;
  cur = { kind, coll, fields, id };
  const canDel = it && (kind !== "member" || (isAdmin() && id !== S.uid) || (it.virtual));
  const extra = kind === "member" && it && isAdmin() && id !== S.uid && !it.virtual ? `<div class="f"><span>Administrador</span><div class="pills"><label><input type="checkbox" name="admin"${it.admin ? " checked" : ""}><span>Puede gestionar el grupo</span></label></div></div>` : "";
  const note = fields.some((f) => f[1] === "multi") && S.members.some((m) => m.virtual) ? '<p class="sub">* Sin móvil: no recibe avisos.</p>' : "";
  $("#sheet").innerHTML = `<form id="frm"><h2>${it ? "Editar" : "Nuevo"}: ${title.toLowerCase()}</h2>${fields.map((f) => field(f, f[1] === "when" ? v : v[f[0]])).join("")}${extra}${note}
  <div class="acts">${canDel ? '<button type="button" class="btn ghost" data-act="del">Borrar</button>' : "<span></span>"}<span style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="cancel">Cancelar</button><button class="btn">Guardar</button></span></div></form>`;
  $("#ov").classList.add("open");
}
function openSheet(kind) {
  cur = { kind };
  if (kind === "notice") {
    $("#sheet").innerHTML = `<form id="fNotice"><h2>Avisar a la familia</h2><p class="sub">Les llega una notificación en unos minutos.</p>
      <div class="chips">${QUICK.map((q) => `<button type="button" data-quick="${esc(q)}">${esc(q)}</button>`).join("")}</div>
      <div class="f"><span>Mensaje</span><input name="text" maxlength="180" required></div>
      <div class="f"><span>Para</span><div class="pills">${S.members.filter((m) => !m.virtual && m.id !== S.uid).map((m) => `<label><input type="checkbox" name="to" value="${esc(m.id)}" checked><span>${esc(m.name)}</span></label>`).join("") || '<span class="sub">Invita primero a alguien con móvil.</span>'}</div></div>
      <div class="acts"><span></span><span style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="cancel">Cancelar</button><button class="btn">Enviar</button></span></div></form>`;
  }
  if (kind === "ios") {
    $("#sheet").innerHTML = `<h2>Instalar en iPhone</h2><ol class="steps"><li>Abre este enlace en <b>Safari</b>.</li><li>Pulsa el botón <b>Compartir</b> (el cuadrado con la flecha hacia arriba).</li><li>Elige <b>Añadir a pantalla de inicio</b>.</li><li>Abre Nido desde el icono nuevo y pulsa <b>Activar avisos</b>.</li></ol><p class="sub">En iPhone los avisos solo funcionan con la app añadida a la pantalla de inicio (iOS 16.4 o posterior).</p><div class="acts"><span></span><button class="btn" data-act="cancel">Entendido</button></div>`;
  }
  $("#ov").classList.add("open");
}
function openAviso(d) {
  if (!d || !d.title) return;
  try { navigator.vibrate?.([250, 120, 250]); } catch (e) {}
  cur = { kind: "aviso", d };
  $("#sheet").innerHTML = `<div class="aviso"><div class="sub">Aviso de Nido</div><h2 style="font-size:26px;margin:6px 0">${esc(d.title)}</h2>${d.body ? `<p style="margin:0 0 14px">${esc(d.body)}</p>` : ""}
    <div class="acts">${d.deliveryId ? '<button class="btn ghost" data-snooze="5">Repetir en 5 min</button>' : "<span></span>"}<button class="btn" data-act="cancel">Entendido</button></div></div>`;
  $("#ov").classList.add("open");
}
async function doSnooze(min, b) {
  const d = cur?.d; if (!d?.deliveryId) return;
  b.disabled = true;
  try {
    await setDoc(doc(db, "repetir", d.deliveryId), { pedido: Timestamp.now() });
    closeForm();
    toast("Te lo repito en unos 5 minutos.");
  } catch (e) { b.disabled = false; toast("No se pudo repetir: puede que el aviso ya tenga más de un día."); }
}
navigator.serviceWorker?.addEventListener("message", (e) => { if (e.data?.type === "nido-aviso") openAviso(e.data.data); });

function openMoveShop(f) {
  cur = { kind: "moveShop", f };
  const opciones = [];
  for (let i = 0; i <= 10 && opciones.length < 8; i++) { const x = addDays(today(), i); if (x !== f && !esFestivo(x)) opciones.push(x); }
  $("#sheet").innerHTML = `<h2>Cambiar el día de la compra</h2><p class="sub">El ${esc(fechaLarga(f))} es festivo. ¿Qué día queréis hacerla esta vez? Solo cambia esta semana; las demás siguen igual.</p>
    <div class="pills">${opciones.map((x) => `<label><input type="radio" name="nuevoDia" value="${x}"><span>${esc(fechaLarga(x))}</span></label>`).join("")}</div>
    <div class="acts"><button class="btn ghost" data-act="cancel">Dejarlo igual</button><button class="btn" data-act="moveShopOk">Cambiar</button></div>`;
  $("#ov").classList.add("open");
}
function openFestivos() {
  cur = { kind: "festivos" };
  const lista = [...S.propios].sort((a, b) => a.date.localeCompare(b.date)).filter((x) => (x.hasta || x.date) >= today());
  const prox = []; for (let i = 0; i <= 90 && prox.length < 6; i++) { const f = addDays(today(), i); const x = festivoDe(f, region(), []); if (x) prox.push([f, x.name]); }
  $("#sheet").innerHTML = `<h2>Festivos y días sin cole</h2>
    <div class="f"><span>Comunidad (festivos oficiales)</span>${isAdmin() ? `<select id="region">${Object.entries(REGIONES).map(([k, v]) => `<option value="${k}"${region() === k ? " selected" : ""}>${esc(v)}</option>`).join("")}</select>` : `<b>${esc(REGIONES[region()] || "")}</b>`}</div>
    ${prox.length ? `<div class="sub">Próximos: ${prox.map(([f, n]) => esc(fechaLarga(f)) + " (" + esc(n) + ")").join(" · ")}</div>` : ""}
    <h3 class="sh">Añadidos por vosotros</h3>
    ${lista.map((x) => `<div class="card row"><div class="grow"><b>${esc(x.name)}</b><div class="sub">${x.tipo === "nocole" ? "Sin cole" : "Festivo local"} · ${fdate(x.date)}${x.hasta && x.hasta !== x.date ? " – " + fdate(x.hasta) : ""}</div></div><button class="btn ghost sm" data-delfest="${esc(x.id)}">Quitar</button></div>`).join("") || '<p class="sub">Aún no hay ninguno. Añade las fiestas de tu pueblo o las vacaciones del cole.</p>'}
    <form id="fFest" class="card" style="margin-top:12px">
      <div class="f"><span>Qué es</span><input name="name" maxlength="60" placeholder="Fiestas del pueblo, Vacaciones de Navidad…" required></div>
      <div class="f"><span>Tipo</span><select name="tipo"><option value="festivo">Festivo local</option><option value="nocole">No hay cole (vacaciones, puente…)</option></select></div>
      <div class="f"><span>Día</span><input type="date" name="date" required></div>
      <div class="f"><span>Hasta (si son varios días)</span><input type="date" name="hasta"></div>
      <div class="acts"><span></span><button class="btn">Añadir</button></div>
    </form>
    <div class="acts"><span></span><button class="btn ghost" data-act="cancel">Cerrar</button></div>`;
  $("#ov").classList.add("open");
}
async function openSettings() {
  cur = { kind: "settings" };
  const m = me(), fams = S.U?.families || [], th = document.documentElement.dataset.theme || "";
  $("#sheet").innerHTML = `<h2>Ajustes</h2>
    <div class="card row"><div class="row grow" data-act="profile" role="button" tabindex="0">${av(S.uid)}<div class="grow" style="margin-left:8px"><b>${esc(m.name)}</b><div class="sub">Tu perfil: nombre, rol y color</div></div></div><button class="btn ghost sm" data-act="profile">Editar</button></div>
    <h3 class="sh">Apariencia</h3>
    <div class="pills" role="radiogroup" aria-label="Tema">${[["", "Automático"], ["light", "Claro"], ["dark", "Oscuro"]].map(([v, l]) => `<label><input type="radio" name="theme" value="${v}"${th === v ? " checked" : ""}><span>${l}</span></label>`).join("")}</div>
    <div class="sub" style="margin-top:6px">Automático sigue el modo claro u oscuro de tu móvil.</div>
    <h3 class="sh">Este móvil</h3>
    <div class="card row"><div class="grow"><b>Avisos</b><div class="sub">${pushOn() ? "Activados." : pushBlocked() ? "Bloqueados: actívalos en los ajustes del móvil." : "Pendientes de permiso."}${m.muted ? " En silencio dentro de Nido." : ""}</div></div>${pushOn() ? `<button class="btn ghost sm" data-act="mute">${m.muted ? "Quitar silencio" : "Silenciar"}</button>` : pushBlocked() ? "" : '<button class="btn sm" data-act="push">Activar</button>'}</div>
    ${!standalone ? `<div class="card row"><div class="grow"><b>Instalar Nido</b><div class="sub">Tenla como app en tu pantalla de inicio.</div></div><button class="btn sm" data-act="install">Instalar</button></div>` : ""}
    <div class="card row"><div class="grow"><b>Tu cuenta</b><div class="sub">${S.user.isAnonymous ? "Sin guardar: vincúlala con Google para no perderla al cambiar de móvil." : "Guardada con " + esc(S.user.email || "Google") + "."}</div></div>${S.user.isAnonymous ? '<button class="btn sm" data-act="google">Vincular</button>' : ""}</div>
    <h3 class="sh">Calendario</h3>
    <div class="card row"><div class="grow"><b>Festivos y días sin cole</b><div class="sub">${esc(REGIONES[region()] || "")} · ${S.propios.length} añadidos por vosotros</div></div><button class="btn sm" data-act="festivos">Ver</button></div>
    <h3 class="sh">Grupo</h3>
    ${isAdmin() ? `<div class="f"><span>Nombre del grupo</span><input id="famName" value="${esc(S.fam.name)}" maxlength="40"></div>` : ""}
    <div class="acts" style="justify-content:flex-start"><button class="btn sm" data-act="groups">Mis grupos (${fams.length})</button><button class="btn ghost sm" data-act="newFam">Crear otro grupo</button><button class="btn ghost sm" data-act="joinFam">Unirme con código</button><button class="btn ghost sm" data-act="leave">Salir de este grupo</button></div>
    <div class="acts"><a href="/privacidad.html" class="sub" style="color:inherit;align-self:center">Privacidad</a><button class="btn" data-act="cancel">Cerrar</button></div>`;
  $("#ov").classList.add("open");
}
async function openGroups() {
  cur = { kind: "groups" };
  const fams = S.U?.families || [];
  $("#sheet").innerHTML = `<h2>Mis grupos</h2><div id="glist"><p class="sub">Cargando…</p></div>
    <div class="acts"><button class="btn ghost" data-act="joinFam">Unirme con un código</button><button class="btn" data-act="newFam">Crear otro grupo</button></div>`;
  $("#ov").classList.add("open");
  const rows = await Promise.all(fams.map(async (f) => { try { const d = await getDoc(doc(db, "families", f)); return d.exists() ? { id: f, name: d.data().name } : null; } catch (e) { return null; } }));
  const box = $("#glist"); if (!box) return;
  box.innerHTML = rows.filter(Boolean).map((g) => `<button class="card row" style="width:100%;border:0;text-align:left${g.id === S.fid ? ";outline:3px solid var(--coral)" : ""}" data-act="switch" data-fid="${esc(g.id)}"><div class="grow"><b>${esc(g.name)}</b><div class="sub">${g.id === S.fid ? "Estás aquí" : "Cambiar a este grupo"}</div></div></button>`).join("") || '<p class="sub">Aún no tienes grupos.</p>';
}
function closeForm() { $("#ov").classList.remove("open"); cur = null; render(); }
function readForm(f) {
  const o = {};
  cur.fields.forEach(([k, type]) => {
    if (type === "multi") o[k] = [...f.querySelectorAll(`[name=${k}]:checked`)].map((i) => i.value);
    else if (type === "days") o[k] = [...f.querySelectorAll(`[name=${k}]:checked`)].map((i) => +i.value);
    else if (type === "check") o[k] = f.elements[k].checked;
    else if (type === "alert") o[k] = +f.elements[k].value;
    else if (type === "color") o[k] = f.querySelector(`[name=${k}]:checked`)?.value || COLORS[0];
    else if (type === "when") {
      const dia = f.querySelector("[name=whenMode]:checked")?.value === "dia";
      o.date = dia ? f.elements.date.value : "";
      o.days = dia ? [] : [...f.querySelectorAll("[name=days]:checked")].map((i) => +i.value);
    }
    else if (f.elements[k]) o[k] = f.elements[k].value.trim();
  });
  if (f.elements.admin) o.admin = f.elements.admin.checked;
  return o;
}

/* ---------- Acciones ---------- */
async function act(a, b) {
  if (a === "cancel") return closeForm();
  if (a === "gate") { await enablePush(); lsSet("nido.pushDone", "1"); return render(); }
  if (a === "push") { await enablePush(); if (cur?.kind === "settings") openSettings(); return; }
  if (a === "profile") return openForm("member", S.uid);
  if (a === "festivos") return openFestivos();
  if (a === "moveShop") return openMoveShop(b.dataset.f);
  if (a === "moveShopOk") {
    const nuevo = $("#sheet [name=nuevoDia]:checked")?.value; if (!nuevo) return toast("Elige un día.");
    const f = cur.f, pl = { ...plan() };
    pl.skip = [...new Set([...(pl.skip || []).filter((x) => x >= today()), f])];
    pl.extra = [...new Set([...(pl.extra || []).filter((x) => x >= today()), nuevo])];
    closeForm();
    const bt = writeBatch(db); bt.set(fdoc("settings", "shop"), pl, { merge: true }); alarmOps(bt, "settings", "shop", pl);
    return run(bt.commit(), `Esta semana la compra es el ${fechaLarga(nuevo)}.`);
  }
  if (a === "notice") return openSheet("notice");
  if (a === "install") {
    if (installEvt) { installEvt.prompt(); installEvt = null; return; }
    if (isIOS) return openSheet("ios");
    return toast("En el menú del navegador (⋮) elige «Instalar aplicación» o «Añadir a pantalla de inicio».");
  }
  if (a === "share") {
    if (navigator.share) { try { await navigator.share({ title: "Nido", text: inviteText() }); } catch (e) {} return; }
    try { await navigator.clipboard.writeText(inviteText()); toast("Invitación copiada."); } catch (e) { toast(inviteText(), 12000); }
    return;
  }
  if (a === "google") {
    const p = new GoogleAuthProvider();
    try { await linkWithPopup(auth.currentUser, p); toast("Cuenta vinculada con Google."); render(); }
    catch (e) {
      if (e.code === "auth/credential-already-in-use") { try { await signInWithPopup(auth, p); toast("Has entrado con tu cuenta de Google."); } catch (x) { toast("No se pudo entrar con Google."); } }
      else toast("No se pudo vincular (" + e.code + ")");
    }
    return;
  }
  if (a === "mute") { const was = me().muted; await run(updateDoc(fdoc("members", S.uid), { muted: !was }), was ? "Avisos activos otra vez." : "Avisos en silencio."); return closeForm(); }
  if (a === "rotate") {
    const code = genCode(), old = S.fam.code, bt = writeBatch(db);
    bt.update(doc(db, "families", S.fid), { code });
    bt.set(doc(db, "invites", code), { familyId: S.fid, createdBy: S.uid });
    bt.delete(doc(db, "invites", old));
    return run(bt.commit(), "Código nuevo. El anterior ya no sirve.");
  }
  if (a === "clrShop") { const d = S.shop.filter((x) => x.done), bt = writeBatch(db); d.forEach((x) => bt.delete(fdoc("shop", x.id))); return run(bt.commit(), d.length + (d.length > 1 ? " productos quitados" : " producto quitado") + " de la lista."); }
  if (a === "untick") { const bt = writeBatch(db); S.shop.filter((x) => x.done).forEach((x) => bt.update(fdoc("shop", x.id), { done: false, doneBy: null })); return run(bt.commit()); }
  if (a === "newFam" || a === "joinFam") { closeForm(); welcomeMode = a === "newFam" ? "create" : "join"; pendingClaim = null; render(); scrollTo(0, 0); return; }
  if (a === "groups") return openGroups();
  if (a === "switch") { closeForm(); tab = "hoy"; return run(setDoc(doc(db, "users", S.uid), { current: b.dataset.fid }, { merge: true })); }
  if (a === "leave") {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Pulsa otra vez para salir"; return; }
    const fid = S.fid;
    await run(deleteDoc(fdoc("members", S.uid)));
    const rest = (S.U.families || []).filter((f) => f !== fid);
    return run(setDoc(doc(db, "users", S.uid), { families: arrayRemove(fid), current: rest[0] || null }, { merge: true }), "Has salido del grupo.");
  }
  if (a === "del") {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "¿Seguro? Pulsa otra vez"; return; }
    const { coll, id } = cur; const it = S[coll].find((x) => x.id === id); closeForm();
    if (coll === "members" && it?.virtual && it.code) { const bt = writeBatch(db); bt.delete(fdoc(coll, id)); bt.delete(doc(db, "invites", it.code)); return run(bt.commit(), "Borrado."); }
    const bt = writeBatch(db); bt.delete(fdoc(coll, id));
    if (ALARM_COLS.includes(coll)) bt.delete(fdoc("alarms", `${coll}_${id}`));
    return run(bt.commit(), "Borrado.");
  }
}

document.addEventListener("click", (e) => {
  if (e.target.closest("#fam")) return openGroups();
  const b = e.target.closest("button,[data-edit],[data-new],[data-act],[data-tab]");
  if (!b) return;
  if (b.dataset.tab) { tab = b.dataset.tab; try { history.replaceState(null, "", "#" + tab); } catch (_) {} render(); scrollTo(0, 0); return; }
  if (b.id === "fab") return openForm(FAB[tab]);
  if (b.id === "setBtn") return openSettings();
  if (b.id === "newGrpBtn") return act("newFam", b);
  if (b.id === "noJoin") { clearJoin(); return render(); }
  if (b.id === "notMe") { pendingClaim = null; pendingJoin = null; lsSet("nido.claim", ""); lsSet("nido.join", ""); return render(); }
  if (b.id === "addPerson") return addDraftPerson();
  if (b.dataset.rmp) { draftPeople.splice(+b.dataset.rmp, 1); return drawPeople(); }
  if (b.id === "googleIn") return act("google", b);
  if (b.dataset.act) return act(b.dataset.act, b);
  if (b.dataset.new) return openForm(b.dataset.new);
  if (b.dataset.snooze) return doSnooze(+b.dataset.snooze, b);
  if (b.dataset.nopuedo || b.dataset.voy || b.dataset.deshacer) {
    e.stopPropagation();
    const accion = b.dataset.nopuedo ? "nopuedo" : b.dataset.voy ? "voy" : "deshacer";
    const [id, f, rol] = (b.dataset.nopuedo || b.dataset.voy || b.dataset.deshacer).split("|");
    b.disabled = true;
    return cambiarTurno(accion, id, f, rol);
  }
  if (b.dataset.skip) {
    e.stopPropagation();
    const [id, f] = b.dataset.skip.split("|"); const ev = S.events.find((x) => x.id === id); if (!ev) return;
    const skip = (ev.skip || []).includes(f) ? ev.skip.filter((x) => x !== f) : [...(ev.skip || []).filter((x) => x >= today()), f];
    const bt = writeBatch(db); bt.update(fdoc("events", id), { skip }); alarmOps(bt, "events", id, { ...ev, skip });
    return run(bt.commit(), skip.includes(f) ? "Apuntado: ese día no se hace y no avisa." : "Vuelve a contar ese día.");
  }
  if (b.dataset.delfest) { run(deleteDoc(fdoc("festivos", b.dataset.delfest))); return setTimeout(openFestivos, 300); }
  if (b.dataset.quick) { const i = $("#fNotice [name=text]"); i.value = b.dataset.quick; i.focus(); return; }
  if (b.dataset.task) {
    const t = S.tasks.find((x) => x.id === b.dataset.task);
    if (t.days?.length) return run(updateDoc(fdoc("tasks", t.id), { ["done." + today()]: t.done?.[today()] ? deleteField() : S.uid }));
    return run(updateDoc(fdoc("tasks", t.id), { done: taskDone(t) ? {} : { [today()]: S.uid } }));
  }
  if (b.dataset.shop) { const x = S.shop.find((i) => i.id === b.dataset.shop); return run(updateDoc(fdoc("shop", x.id), { done: !x.done, doneBy: x.done ? null : S.uid })); }
  if (b.dataset.take) {
    const [mid, t] = b.dataset.take.split("|"); const k = logKey(mid, t);
    return run(S.log[k] ? deleteDoc(fdoc("log", k)) : setDoc(fdoc("log", k), { med: mid, date: today(), time: t, by: S.uid, at: serverTimestamp() }));
  }
  if (b.dataset.edit) return openForm(b.dataset.edit, b.dataset.id);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && cur) closeForm();
  if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-edit][role=button]")) { e.preventDefault(); e.target.click(); }
  if (e.key === "Enter" && (e.target.id === "pName" || e.target.id === "pRole")) { e.preventDefault(); addDraftPerson(); }
});
$("#ov").addEventListener("click", (e) => { if (e.target.id === "ov") closeForm(); });

document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target, btn = f.querySelector("button:not([type=button])");
  const color = () => f.querySelector("[name=color]:checked")?.value || COLORS[0];
  if (f.id === "fCreate") {
    btn.disabled = true;
    if ($("#pName")?.value.trim()) addDraftPerson();
    try { await createFamily(f.elements.fam.value.trim(), f.elements.name.value.trim(), color(), draftPeople); clearJoin(); }
    catch (x) { console.error(x); toast("No se pudo crear (" + (x.code || x.message) + ")"); btn.disabled = false; }
    return;
  }
  if (f.id === "fJoin") {
    btn.disabled = true;
    try {
      await joinFamily(f.elements.code.value, f.elements.name.value.trim(), color()); clearJoin();
    }
    catch (x) { console.error(x); toast(x.code === "permission-denied" || String(x.code).includes("not-found") ? "Ese código ya no es válido. Pide el nuevo." : x.message); btn.disabled = false; }
    return;
  }
  if (f.id === "qshop") {
    const n = f.elements.name.value.trim(); if (!n) return;
    const cat = f.elements.cat.value; lsSet("nido.shopcat", cat);
    f.elements.name.value = ""; f.elements.name.focus();
    run(addDoc(fcol("shop"), { name: n, qty: "", cat, by: S.uid, done: false, at: serverTimestamp() }));
    return;
  }
  if (f.id === "fFest") {
    const name = f.elements.name.value.trim(), date = f.elements.date.value, hasta = f.elements.hasta.value;
    if (!name || !date) return toast("Pon qué es y el día.");
    if (hasta && hasta < date) return toast("«Hasta» tiene que ser después del día.");
    await run(addDoc(fcol("festivos"), { name, tipo: f.elements.tipo.value, date, ...(hasta ? { hasta } : {}), by: S.uid }), "Añadido.");
    return setTimeout(openFestivos, 300);
  }
  if (f.id === "fNotice") {
    const text = f.elements.text.value.trim();
    const to = [...f.querySelectorAll("[name=to]:checked")].map((i) => i.value);
    if (!text || !to.length) return toast("Escribe el mensaje y elige a quién.");
    closeForm();
    return run(addDoc(fcol("notices"), { text, to, by: S.uid, at: serverTimestamp(), enviado: false }), "Enviado: les llegará en unos minutos.");
  }
  if (f.id === "frm") {
    const o = readForm(f);
    const req = cur.fields[0][0];
    if (!o[req]) { f.elements[req]?.focus(); return toast("Falta rellenar «" + cur.fields[0][2] + "»."); }
    const { kind, coll, id } = cur;
    if (kind === "event" && f.querySelector("[name=whenMode]:checked")?.value === "dia" && !o.date) return toast("Elige la fecha de la cita.");
    if (kind === "event" && !o.date && !o.days.length) return toast("Elige qué días se repite.");
    if (kind === "event" && o.pick && !o.end) return toast("Pon la hora de fin para avisar a quien recoge.");
    if (kind === "med" && !times({ times: o.times }).length) return toast("Escribe al menos una hora, por ejemplo 09:00.");
    if (kind === "shop") lsSet("nido.shopcat", o.cat);
    closeForm();
    if (kind === "member" && !id) { const bt = writeBatch(db); addPersonOps(bt, S.fid, o); return run(bt.commit(), "Añadido. Pulsa «Invitar» para mandarle su enlace."); }
    const bt = writeBatch(db);
    if (id) {
      bt.update(fdoc(coll, id), o);
      if (ALARM_COLS.includes(coll)) alarmOps(bt, coll, id, { ...S[coll].find((x) => x.id === id), ...o });
      return run(bt.commit(), "Guardado.");
    }
    const extra = { by: S.uid, at: serverTimestamp() };
    if (kind === "task") extra.done = {};
    if (kind === "shop") extra.done = false;
    const ref = doc(fcol(coll));
    bt.set(ref, { ...o, ...extra });
    if (ALARM_COLS.includes(coll)) alarmOps(bt, coll, ref.id, o);
    return run(bt.commit(), "Guardado. Toda la familia lo ve ya.");
  }
});
document.addEventListener("change", (e) => {
  if (e.target.name === "whenMode") {
    const dia = e.target.value === "dia";
    $("#frm .when-sem").hidden = dia; $("#frm .when-dia").hidden = !dia;
    if (dia && !$("#frm [name=date]").value) $("#frm [name=date]").value = today();
  }
  if (e.target.id === "qcat") lsSet("nido.shopcat", e.target.value);
  if (e.target.classList.contains("spDay") || e.target.id === "spTime") {
    const plan = { days: [...document.querySelectorAll(".spDay:checked")].map((i) => +i.value), time: $("#spTime").value || "10:00" };
    const bt = writeBatch(db);
    bt.set(fdoc("settings", "shop"), plan, { merge: true });
    alarmOps(bt, "settings", "shop", plan);
    run(bt.commit());
  }
  if (e.target.name === "theme") { try { localStorage.setItem("nido.theme", e.target.value); } catch (_) {} applyTheme(); }
  if (e.target.id === "filt") { filt = e.target.value; render(); }
  if (e.target.id === "region") run(updateDoc(doc(db, "families", S.fid), { region: e.target.value }), "Comunidad cambiada.");
  if (e.target.id === "famName" && e.target.value.trim()) run(updateDoc(doc(db, "families", S.fid), { name: e.target.value.trim() }), "Nombre cambiado.");
});
addEventListener("hashchange", () => { const h = location.hash.slice(1); if (TABS.some((t) => t[0] === h)) { tab = h; render(); } });
setInterval(() => { if (tab === "hoy" && !cur) render(); }, 30000);
