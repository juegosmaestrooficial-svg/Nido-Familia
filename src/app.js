// Nido · app web (PWA) conectada a Firebase
import { initializeApp } from "firebase/app";
import { getAuth, onAuthStateChanged, signInAnonymously, GoogleAuthProvider, linkWithPopup, signInWithPopup, connectAuthEmulator } from "firebase/auth";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection, onSnapshot, writeBatch,
  serverTimestamp, arrayUnion, arrayRemove, deleteField, query, where, orderBy, limit, Timestamp, runTransaction, connectFirestoreEmulator, increment
} from "firebase/firestore";
import { firebaseConfig } from "./config.js";
import { buildSlots, shopSlots, alarmDoc, replaceRefs, zona, avisa, LEAD, dowDe, addDays, cambiosDe, antes, avisoTxt, OPC_AVISO, segundo, HORAS_RESUMEN } from "./alarmas.js";
import { PLUS, estadoPlus, icsDe, enlaceGoogle, prepararFoto } from "./plus.js";
import { festivoDe, festivosDe, COMUNIDADES, ZONAS, nombreRegion, partes, faltaZona } from "./festivos.js";

/* ---------- Firebase ---------- */
// VITE_EMULADOR solo existe en la versión de pruebas (GitHub, rama de pruebas): usa el simulador de Firebase,
// nunca el proyecto real. En la web publicada no está, y este código ni siquiera entra en el archivo final.
const EMU = import.meta.env.VITE_EMULADOR;
// VITE_DEMO: versión de demostración (/demo) con datos guardados solo en el navegador y selector de persona.
const DEMO = import.meta.env.VITE_DEMO;
const app = initializeApp(EMU ? { ...firebaseConfig, projectId: "demo-nido" } : firebaseConfig);
const auth = getAuth(app);
if (EMU) connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
let db;
try { db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
catch (e) { db = initializeFirestore(app, {}); }
if (EMU) connectFirestoreEmulator(db, "127.0.0.1", 8080);

/* ---------- Utilidades ---------- */
const $ = (s) => document.querySelector(s);
// La página no se desliza: solo el contenido (main). La cabecera se queda arriba y la barra abajo.
const subir = () => { const m = document.querySelector("main"); if (m) m.scrollTop = 0; };
/* Color elegido: calma, noche, pizarra o '' (automático: Calma de día, Noche si el móvil está en modo oscuro).
   Quien tenía «Claro» u «Oscuro» pasa a Calma o Noche. */
const COLORES = { calma: "#f6f4ef", noche: "#0e131d", pizarra: "#fbfaf5" };
const colorElegido = () => { let c = "", t = ""; try { c = localStorage.getItem("nido.color") || ""; t = localStorage.getItem("nido.theme") || ""; } catch (e) {} return COLORES[c] ? c : { light: "calma", dark: "noche" }[t] || ""; };
const oscuroMQ = matchMedia("(prefers-color-scheme: dark)");
const applyTheme = () => { const c = colorElegido() || (oscuroMQ.matches ? "noche" : "calma"); document.documentElement.dataset.color = c; const m = document.getElementById("tcolor"); if (m) m.content = COLORES[c]; };
applyTheme(); try { oscuroMQ.addEventListener("change", applyTheme); } catch (e) {}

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
const TICK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const QUICK = ["Llego en 10 minutos", "La cena está lista", "Salgo ya a recogeros", "¿Alguien puede comprar pan?", "Llegaré tarde", "Ya estoy en casa"];
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const INV_DIAS = 7; // un enlace personal caduca a los 7 días
const expiraEn = () => Timestamp.fromMillis(Date.now() + INV_DIAS * 864e5);
const genCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => CODE_CHARS[b % CODE_CHARS.length]).join("");
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
// En la demo, lo que se recuerda en el móvil va aparte, para no mezclarlo con la app de verdad
const lsGet = (k) => { try { return localStorage.getItem(DEMO ? "demo." + k : k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(DEMO ? "demo." + k : k, v); } catch (e) {} };

function toast(msg, t = 5000) { const el = $("#toast"); el.textContent = msg; el.classList.add("show"); clearTimeout(toast.h); toast.h = setTimeout(() => el.classList.remove("show"), t); }
async function run(p, ok) { try { await p; if (ok) toast(ok); } catch (e) { console.error(e); toast("No se pudo guardar (" + (e.code || e.message) + ")"); } }

/* ---------- Estado ---------- */
const COLS = ["events", "tasks", "shop", "meds", "notes", "contacts"];
const S = { solicitudes: [], propios: [], shopAlarm: undefined, shopPlanOk: false, propiosOk: false, shopPlan: null, uid: null, user: null, U: null, fid: null, fam: null, members: [], events: [], tasks: [], shop: [], meds: [], notes: [], contacts: [], log: {}, notices: [], ready: false };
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
const TABS = [["hoy", "Hoy"], ["agenda", "Agenda"], ["compra", "Compra"], ["tareas", "Tareas"], ["salud", "Salud"], ["familia", "Familia"]];
if (TABS.some((t) => t[0] === location.hash.slice(1))) tab = location.hash.slice(1);
// Notas ya no es una pestaña: está dentro de Hoy (los enlaces antiguos a #notas llevan a Hoy)
const FAB = { hoy: "event", agenda: "event", tareas: "task", compra: "shop", salud: "med", familia: "member" };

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
const medOnF = (m, f) => (m.days || []).includes(dowDe(f)) && (!m.until || f <= m.until);
const medOn = (m) => medOnF(m, today());
// Avisos de una actividad un día: a quien lleva (antes del inicio), a quien recoge (antes del fin) y a otros.
// at: minuto del aviso contado desde las 00:00 de ese día (negativo si cae el día anterior).
function evAlerts(e, f = today()) {
  const out = [];
  if (!avisa(e) || !e.time) return out;
  const kids = (e.who || []).filter(mem).map(nm).join(", "), k = kids ? ` (${kids})` : "";
  const r = quien(e, f, "resp"), p = quien(e, f, "pick"), aR = antes(e, "avisoR"), aP = antes(e, "avisoP");
  if (r && aR >= 0) out.push({ at: toMin(e.time) - aR, t: e.time, label: `Llevar: ${e.title}${k}`, sub: e.place || "", to: [r] });
  if (p && e.end && aP >= 0) out.push({ at: toMin(e.end) - aP, t: e.end, label: `Recoger: ${e.title}${k}`, sub: e.place || "", to: [p] });
  const others = (e.notify || []).filter((x) => x !== e.resp && x !== e.pick);
  if (others.length) out.push({ at: toMin(e.time) - (aR >= 0 ? aR : LEAD), t: e.time, label: e.title, sub: r ? "Lleva: " + nm(r) : "", to: others });
  return out;
}
/** Mis próximos avisos de hoy (también los «el día antes» de lo de mañana). */
function misAvisos() {
  const out = [], uid = S.uid, n = nowMin();
  for (const off of [0, 1]) {
    const f = addDays(today(), off), base = off * 1440, cuando = off ? "Mañana a las " : "Empieza a las ";
    S.events.filter((e) => ocurre(e, f)).forEach((e) => evAlerts(e, f).forEach((x) => x.to.includes(uid) && out.push({ ...x, at: base + x.at, cuando })));
    S.meds.filter((m) => medOnF(m, f) && (m.notify || []).includes(uid)).forEach((m) => { const a = antes(m, "aviso"); if (a >= 0) times(m).forEach((t) => { if (!off && S.log[logKey(m.id, t)]) return; /* ya dada */ out.push({ at: base + toMin(t) - a, t, label: m.name, sub: nm(m.person), cuando }); }); });
    S.tasks.filter((t) => t.time && t.who === uid && (off ? t.days?.includes(dowDe(f)) || t.date === f : taskToday(t) && !taskDone(t))).forEach((t) => { const a = antes(t, "aviso"); if (a >= 0) out.push({ at: base + toMin(t.time) - a, t: t.time, label: t.title, sub: "Tarea", cuando }); });
  }
  return out.filter((a) => a.at >= n && a.at < 1440).sort((a, b) => a.at - b.at);
}
/** «Papá (lleva, 30 min antes), Mamá (recoge, a la hora)» */
function avisosTxt(e, f) {
  const r = f ? quien(e, f, "resp") : e.resp, p = f ? quien(e, f, "pick") : e.pick, aR = antes(e, "avisoR"), aP = antes(e, "avisoP");
  const a = [mem(r) && aR >= 0 && `${nm(r)} (lleva, ${avisoTxt(aR)})`, mem(p) && e.end && aP >= 0 && `${nm(p)} (recoge, ${avisoTxt(aP)})`];
  const otros = (e.notify || []).filter((x) => x !== e.resp && x !== e.pick && mem(x)).map(nm);
  if (otros.length) a.push(`${otros.join(", ")} (${avisoTxt(aR >= 0 ? aR : LEAD)})`);
  return a.filter(Boolean).join(", ");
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
    if ((S.U.esperando || []).length) comprobarEspera(false);
  }, (e) => showFatal("Error al cargar tu cuenta: " + e.code));
  refreshPushToken();
});

function showFatal(msg) { $("#view").innerHTML = `<div class="empty" style="margin-top:40px">${esc(msg)}</div>`; }

function openFamily(fid) {
  unsubs.forEach((u) => u()); unsubs = [];
  Object.assign(S, { solicitudes: [], propios: [], shopAlarm: undefined, shopPlanOk: false, propiosOk: false, shopPlan: null, fid, fam: null, members: [], events: [], tasks: [], shop: [], meds: [], notes: [], contacts: [], log: {}, notices: [], ready: !fid });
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
  unsubs.push(onSnapshot(doc(db, "families", fid), (s) => { S.fam = s.exists() ? { id: s.id, ...s.data() } : null; S.ready = true; schedule(); syncShopAlarm(); }, lost));
  unsubs.push(onSnapshot(fcol("members"), (s) => { S.members = map(s).sort((a, b) => ms(a.joinedAt) - ms(b.joinedAt)); schedule(); }, lost));
  COLS.forEach((c) => unsubs.push(onSnapshot(fcol(c), (s) => { S[c] = map(s); schedule(); }, () => {})));
  const weekAgo = (() => { const d = new Date(); d.setDate(d.getDate() - 7); return ymd(d); })();
  unsubs.push(onSnapshot(query(fcol("log"), where("date", ">=", weekAgo)), (s) => { S.log = Object.fromEntries(s.docs.map((d) => [d.id, d.data()])); schedule(); }, () => {}));
  unsubs.push(onSnapshot(fdoc("settings", "shop"), (s) => { S.shopPlan = s.exists() ? s.data() : null; S.shopPlanOk = true; schedule(); syncShopAlarm(); }, () => {}));
  unsubs.push(onSnapshot(fcol("festivos"), (s) => { S.propios = s.docs.map((d) => ({ id: d.id, ...d.data() })); S.propiosOk = true; schedule(); syncShopAlarm(); }, () => {}));
  unsubs.push(onSnapshot(fdoc("alarms", "settings_shop"), (s) => { S.shopAlarm = s.exists() ? s.data() : null; syncShopAlarm(); }, () => {}));
  unsubs.push(onSnapshot(query(fcol("notices"), orderBy("at", "desc"), limit(15)), (s) => { S.notices = map(s); schedule(); }, () => {}));
  // Solo los administradores pueden ver quién pide entrar (para los demás, las reglas no lo dejan y no se muestra nada)
  unsubs.push(onSnapshot(fcol("solicitudes"), (s) => { S.solicitudes = map(s); schedule(); }, () => { S.solicitudes = []; }));
}
let raf = 0;
function schedule() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (!cur) render(); }); }

/* ---------- Avisos: se guardan junto a cada cosa en families/{fid}/alarms ---------- */
const namesMap = () => Object.fromEntries(S.members.map((m) => [m.id, m.name]));
/** Añade al lote el documento de avisos de un elemento (o lo borra si ya no tiene avisos). */
function alarmOps(b, coll, id, data) {
  const ref = fdoc("alarms", `${coll}_${id}`);
  if (data && !esPlus() && data.aviso2 != null) data = { ...data, aviso2: -1 }; // el segundo aviso es de Plus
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
function turnoBtns(e, f, cambiar) {
  if (!f || f < today()) return "";
  const out = [];
  if (cambiar && (e.resp || e.pick) && !e.date) out.push(`<button class="btn ghost sm" data-undia="${esc(e.id)}" data-f="${f}">Cambiar este día</button>`);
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
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const fechaMes = (f) => { const [, m, d] = f.split("-").map(Number); return `${DN[dowDe(f)].toLowerCase()} ${d} de ${MESES[m - 1]}`; };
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
  b.set(doc(db, "invites", code), { familyId: fref.id, createdBy: S.uid, famName });
  people.forEach((p) => addPersonOps(b, fref.id, p, true));
  b.set(doc(db, "users", S.uid), { families: arrayUnion(fref.id), current: fref.id }, { merge: true });
  await b.commit();
  draftPeople = [];
  tab = "familia";
  toast(people.length ? "¡Grupo creado! Manda a cada uno su enlace por WhatsApp." : "¡Grupo creado! Ahora invita a los tuyos.");
}
/** Alta de una persona creada por ti. Si administras el grupo, con su enlace personal (un solo uso, 7 días). */
function addPersonOps(b, fid, p, admin) {
  const mref = doc(collection(db, "families", fid, "members"));
  const m = { name: p.name, color: p.color, role: p.role || "", admin: false, virtual: true, joinedAt: serverTimestamp() };
  if (admin) Object.assign(m, invitarOps(b, fid, mref.id, m));
  b.set(mref, m);
}
/** Crea un enlace personal nuevo para una persona (y anula el anterior). Devuelve los campos para su ficha. */
function invitarOps(b, fid, mid, x) {
  const code = genCode(), expira = expiraEn();
  if (x.code) b.delete(doc(db, "invites", x.code));
  b.set(doc(db, "invites", code), { familyId: fid, memberId: mid, createdBy: S.uid, name: x.name, color: x.color, role: x.role || "", expira });
  return { code, codeExp: expira };
}
const enlaceVivo = (x) => !!(x.code && ms(x.codeExp) > Date.now());
const hastaTxt = (x) => new Date(ms(x.codeExp)).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
async function joinFamily(code, name, color) {
  code = code.trim().toUpperCase();
  let inv;
  try { inv = await getDoc(doc(db, "invites", code)); }
  catch (x) { throw new Error("Este enlace ha caducado. Pide uno nuevo a quien te lo mandó."); } // las reglas no dejan leer los caducados
  if (!inv.exists()) throw new Error("Ese código no existe o ya no es válido. Pide uno nuevo.");
  const d = inv.data(), fid = d.familyId;
  if ((S.U?.families || []).includes(fid)) { await setDoc(doc(db, "users", S.uid), { current: fid }, { merge: true }); return; }
  if (d.memberId) { // código personal: entra como esa persona
    if (!(ms(d.expira) > Date.now())) throw new Error("Este enlace ha caducado. Pide uno nuevo a quien te lo mandó.");
    return claimMember(code, d);
  }
  // Código general del grupo: queda pendiente hasta que un administrador lo acepte
  try { await setDoc(doc(db, "families", fid, "solicitudes", S.uid), { name, color, joinCode: code, at: serverTimestamp(), avisado: false }); }
  catch (x) { if (x.code !== "permission-denied") throw x; } // ya lo habías pedido
  await setDoc(doc(db, "users", S.uid), { esperando: arrayUnion(fid), esperandoNombre: { [fid]: d.famName || "" } }, { merge: true });
  clearJoin(); render(); subir();
  toast("Solicitud enviada. Entrarás cuando un administrador te acepte.");
}
/** Mira si ya te han aceptado (o rechazado) en los grupos que pediste con el código general. */
let comprobando = false;
async function comprobarEspera(manual) {
  const lista = S.U?.esperando || [];
  if (!lista.length || comprobando) return;
  comprobando = true;
  try {
    for (const fid of lista) {
      const m = await getDoc(doc(db, "families", fid, "members", S.uid)).catch(() => null);
      if (m?.exists()) {
        await setDoc(doc(db, "users", S.uid), { families: arrayUnion(fid), current: fid, esperando: arrayRemove(fid) }, { merge: true });
        tab = "hoy"; toast("¡Te han aceptado! Ya estás dentro."); continue;
      }
      const sol = await getDoc(doc(db, "families", fid, "solicitudes", S.uid)).catch(() => null);
      if (sol && !sol.exists()) {
        await setDoc(doc(db, "users", S.uid), { esperando: arrayRemove(fid) }, { merge: true });
        toast("No te han aceptado en el grupo. Si es un error, pide que te manden un enlace personal.", 9000);
      } else if (manual) toast("Todavía no te han aceptado.");
    }
  } finally { comprobando = false; }
}
setInterval(() => comprobarEspera(false), 15000);
async function cancelarEspera(fid) {
  await run(deleteDoc(doc(db, "families", fid, "solicitudes", S.uid)).catch(() => {}));
  await run(setDoc(doc(db, "users", S.uid), { esperando: arrayRemove(fid) }, { merge: true }), "Solicitud cancelada.");
}
const esperaTxt = (fid) => S.U?.esperandoNombre?.[fid] ? `«${S.U.esperandoNombre[fid]}»` : "el grupo";
function viewEspera() {
  return (S.U?.esperando || []).map((fid) => `<div class="card warn"><b>Esperando a que te acepten en ${esc(esperaTxt(fid))}</b><div class="sub">Has entrado con el código del grupo: un administrador tiene que aceptarte. Te avisaremos aquí.</div>
    <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="esperaMirar">Comprobar ahora</button><button class="btn ghost sm" data-espera-no="${esc(fid)}">Cancelar solicitud</button></div></div>`).join("");
}
/** Administradores: quien ha pedido entrar con el código general. */
function viewSolicitudes() {
  if (!isAdmin() || !S.solicitudes.length) return "";
  return `<div class="sec"><h2>Piden entrar</h2></div>` + S.solicitudes.map((x) => `<div class="card hueco"><div class="row"><span class="av" style="--c:${esc(x.color || COLORS[0])}">${esc((x.name || "?")[0].toUpperCase())}</span><div class="grow" style="margin-left:8px"><b>${esc(x.name)}</b><div class="sub">Ha usado el código del grupo · ${esc(new Date(ms(x.at) || Date.now()).toLocaleString("es-ES", { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }))}</div></div></div>
    <div class="sub" style="margin-top:6px">Acepta solo si sabes quién es: verá la agenda, los niños y las medicinas.</div>
    <div style="margin-top:10px;display:flex;gap:8px"><button class="btn sm" data-aceptar="${esc(x.id)}">Aceptar</button><button class="btn ghost sm" data-rechazar="${esc(x.id)}">Rechazar</button></div></div>`).join("");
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
  if (DEMO) return toast("En la demo no hay avisos al móvil. En la app de verdad, aquí se activan.");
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
  if (DEMO) return;
  if (pushPosible() && Notification.permission === "granted") suscribir().catch(() => {});
}
const pushOn = () => window.Notification?.permission === "granted" && lsGet("nido.push") === "1";

/* ---------- Instalar ---------- */
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; schedule(); });
addEventListener("appinstalled", () => { installEvt = null; toast("Nido instalada en tu pantalla de inicio."); });
if ("serviceWorker" in navigator && !DEMO) swReg().catch(() => {});
addEventListener("online", () => ($("#offline").hidden = true));
addEventListener("offline", () => ($("#offline").hidden = false));

/* ---------- Avisos obligatorios al empezar ----------
 * Ningún sistema (Android 13+, iPhone) deja a una app activar notificaciones sin que la persona
 * pulse "Permitir" una vez. Por eso es un paso obligatorio nada más entrar, no un ajuste escondido. */
function pushGate() {
  if (DEMO) return false;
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
const pushBlocked = () => !DEMO && "Notification" in window && Notification.permission === "denied";

/* ---------- Pintar ---------- */
function render() {
  const inFam = !!(S.fid && S.fam && me());
  $("#hdr").hidden = $("#nav").hidden = !inFam;
  $("#fab").hidden = !inFam || !FAB[tab] || (tab === "compra" && S.shop.some((x) => x.done));
  $("#offline").hidden = navigator.onLine;
  if (!S.uid || !S.ready) return;
  if (isIOS && !standalone && !S.fid) { $("#view").innerHTML = viewIOSFirst(); return; }
  if (welcomeMode || (pendingJoin && !(inFam && S.fam.code === pendingJoin))) { $("#view").innerHTML = viewEspera() + viewWelcome(welcomeMode || "join"); drawPeople(); return; }
  if (!S.fid && (S.U?.esperando || []).length) { $("#view").innerHTML = `<div class="welcome"><div class="hello"><div class="logo"></div><h1>Nido</h1></div>${viewEspera()}<p class="sub" style="text-align:center"><button class="btn ghost sm" data-act="newFam">Crear un grupo</button> <button class="btn ghost sm" data-act="joinFam">Usar otro código</button></p></div>`; return; }
  if (!S.fid) { $("#view").innerHTML = viewWelcome("create"); drawPeople(); return; }
  if (!inFam) return ($("#view").innerHTML = `<div class="splash"><div class="logo"></div><p>Abriendo tu familia…</p></div>`);
  const m = me();
  $("#yo").textContent = (m.name || "?")[0].toUpperCase(); $("#yo").style.setProperty("--c", m.color || "");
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

/* ---------- Nido Plus ---------- */
const plus = () => estadoPlus(S.fam);
const esPlus = () => plus().activo;
const PLUSTAG = '<span class="plus" title="Nido Plus">PLUS</span>';
const fechaCorta = (x) => new Date(x).toLocaleDateString("es-ES", { day: "numeric", month: "long" });
function plusEstadoTxt() {
  const p = plus();
  if (p.motivo === "prueba") return "Estás probando Nido con Plus incluido. Lo marcado con PLUS no estará en la versión gratuita.";
  if (p.motivo === "regalo") return `Tenéis Plus gratis hasta el ${fechaCorta(p.hasta)}.`;
  if (p.motivo === "pagado") return `Plus activo hasta el ${fechaCorta(p.hasta)}.`;
  return "Ahora usáis la versión gratuita.";
}
function openPlus() {
  cur = { kind: "plus" };
  const p = plus();
  const F = [["Fotos y documentos", "Adjunta fotos a actividades, medicinas y notas: recetas, justificantes del cole, informes, la circular de la excursión…"],
    ["Pasar al calendario", "Lleva las actividades al calendario del iPhone o de Google, con su aviso. Todas o solo las tuyas."],
    ["Segundo aviso", "Dos avisos para lo importante: por ejemplo, el día antes y 10 minutos antes."],
    ["Resumen del día", "Cada mañana, a la hora que elijas, lo que tienes hoy: a quién llevas, a quién recoges, tareas y medicinas."]];
  $("#sheet").innerHTML = `<div class="shbar"><button type="button" class="shx" data-act="cancel" aria-label="Cerrar">✕</button><h2>Nido Plus</h2><span></span></div>
    <div class="card ${p.activo ? "ok" : ""}"><b>${esc(plusEstadoTxt())}</b>${p.motivo === "prueba" ? '<div class="sub">Ahora mismo no se puede pagar nada: Plus es gratis para todos mientras se prueba la app.</div>' : ""}</div>
    ${F.map(([t, d]) => `<div class="card"><b>${esc(t)}</b> ${PLUSTAG}<div class="sub">${esc(d)}</div></div>`).join("")}
    <div class="card"><b>Para toda la familia: ${esc(PLUS.precioMes)} al mes o ${esc(PLUS.precioAno)} al año</b>
      <div class="sub">Un solo pago vale para todo el grupo. Cuando Nido salga en Google Play y App Store, cada familia tendrá ${PLUS.pruebaDias} días de Plus gratis para probarlo.</div></div>
    <p class="sub">Todo lo demás es y seguirá siendo gratis y sin anuncios: agenda, compra, tareas, medicinas, avisos, «No puedo / Voy yo»…</p>
    <div class="acts"><span></span><button class="btn" data-act="cancel">Entendido</button></div>`;
  $("#ov").classList.add("open");
}
/** Bloque de un extra de Plus cuando el grupo no lo tiene. */
const sinPlus = (txt) => `<div class="card"><b>${esc(txt)}</b> ${PLUSTAG}<div class="sub">Es parte de Nido Plus.</div><button type="button" class="btn ghost sm" data-act="plus" style="margin-top:8px">Ver Nido Plus</button></div>`;

/* ---------- Fotos y documentos (Plus) ---------- */
const FOTO_COLS = ["events", "meds", "notes"];
async function cargarFotos() {
  const box = $("#fotosBox"); if (!box) return;
  const ref = box.dataset.ref;
  let fs = [];
  try { fs = (await getDocs(query(fcol("fotos"), where("ref", "==", ref)))).docs.map((d) => ({ id: d.id, ...d.data() })); } catch (x) { console.error(x); }
  if (!$("#fotosBox")) return;
  fs.sort((a, b) => ms(a.at) - ms(b.at));
  $("#fotosBox .fotosgrid").innerHTML = fs.map((f) => `<button type="button" class="foto" data-foto="${esc(f.id)}" aria-label="Ver foto"><img src="${esc(f.mini)}" alt=""></button>`).join("")
    + `<label class="foto mas" aria-label="Añadir foto"><input type="file" accept="image/*" multiple id="fotoIn" hidden><span>＋</span><small>Añadir</small></label>`;
}
function fotosHtml(coll, id) {
  if (!FOTO_COLS.includes(coll)) return "";
  if (!esPlus()) return sinPlus("Fotos y documentos");
  if (!id) return `<div class="f"><span>Fotos y documentos ${PLUSTAG}</span><span class="hint">Guarda primero y luego podrás añadir fotos (recetas, justificantes, informes…).</span></div>`;
  setTimeout(cargarFotos, 0);
  return `<div class="f" id="fotosBox" data-ref="${coll}/${esc(id)}"><span>Fotos y documentos ${PLUSTAG}</span><div class="fotosgrid"><span class="sub">Cargando…</span></div><span class="hint">Recetas, justificantes del cole, informes… Se ven en todos los móviles de la familia.</span></div>`;
}
async function subirFotos(files) {
  const box = $("#fotosBox"); if (!box || !files.length) return;
  const [coll, id] = box.dataset.ref.split("/");
  let ok = 0;
  for (const file of [...files].slice(0, 6)) {
    toast(`Preparando foto ${ok + 1}…`, 20000);
    try {
      const f = await prepararFoto(file, DEMO ? { max: 900, limite: 180000 } : {});
      const bt = writeBatch(db);
      bt.set(doc(fcol("fotos")), { ref: box.dataset.ref, ...f, by: S.uid, at: serverTimestamp() });
      bt.update(fdoc(coll, id), { nfotos: increment(1) });
      await bt.commit(); ok++;
    } catch (x) { console.error(x); toast(x.message?.startsWith("Elige") || x.message?.startsWith("No se ha") || x.message?.startsWith("La foto") ? x.message : DEMO ? "En la demo caben pocas fotos: borra alguna o pulsa Reiniciar." : "No se pudo guardar la foto (" + (x.code || x.message) + ")"); return cargarFotos(); }
  }
  toast(ok === 1 ? "Foto guardada. Toda la familia la ve ya." : `${ok} fotos guardadas.`);
  cargarFotos();
}
async function verFoto(id) {
  const v = document.createElement("div"); v.id = "visor"; v.innerHTML = '<p class="sub">Cargando…</p>'; document.body.appendChild(v);
  const d = await getDoc(fdoc("fotos", id)).catch(() => null);
  if (!d?.exists()) { v.remove(); return toast("Esa foto ya no está."); }
  const f = d.data();
  v.innerHTML = `<div class="vbar"><button type="button" class="shx" data-visor="cerrar" aria-label="Cerrar">✕</button><span class="sub">${av(f.by)} ${esc(nm(f.by))} · ${esc(new Date(ms(f.at) || Date.now()).toLocaleDateString("es-ES", { day: "numeric", month: "short" }))}</span><button type="button" class="btn ghost sm" data-visor="borrar" data-id="${esc(id)}" data-ref="${esc(f.ref)}">Borrar</button></div>
    <div class="vimg"><img src="${esc(f.img)}" alt="Foto"></div>`;
}
async function borrarFoto(id, ref) {
  const [coll, pid] = ref.split("/");
  const bt = writeBatch(db); bt.delete(fdoc("fotos", id));
  if (S[coll]?.some((x) => x.id === pid)) bt.update(fdoc(coll, pid), { nfotos: increment(-1) });
  await run(bt.commit(), "Foto borrada.");
  $("#visor")?.remove(); cargarFotos();
}
/** Al borrar algo, se borran también sus fotos. */
async function borrarFotosDe(coll, id) {
  if (!FOTO_COLS.includes(coll)) return;
  try { const q = await getDocs(query(fcol("fotos"), where("ref", "==", `${coll}/${id}`))); if (q.docs.length) { const bt = writeBatch(db); q.docs.forEach((d) => bt.delete(d.ref)); await bt.commit(); } } catch (x) { console.error(x); }
}
const clip = (x) => (x.nfotos > 0 ? ` · 📎 ${x.nfotos}` : "");

/* ---------- Pasar al calendario (Plus) ---------- */
const esIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const leadCal = (e) => { const a = antes(e, "avisoR"); return a >= 0 ? a : antes(e, "avisoP"); };
async function entregarIcs(texto, nombre) {
  const file = new File([texto], nombre, { type: "text/calendar" });
  if (esIOS() && !standalone) { location.href = "data:text/calendar;charset=utf-8," + encodeURIComponent(texto); return; }
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: "Nido" }); return; } catch (x) { if (x.name === "AbortError") return; }
  }
  const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  toast("Descargado «" + nombre + "». Ábrelo para añadirlo a tu calendario.", 8000);
}
const optsCal = () => ({ tz: zona(S.fam?.tz), hoy: today(), nombres: namesMap(), leadDe: leadCal });
function calHtml(e) {
  if (!e || !e.time) return "";
  if (!esPlus()) return sinPlus("Pasar al calendario");
  const g = enlaceGoogle(e, optsCal());
  return `<div class="f"><span>Pasar al calendario ${PLUSTAG}</span><div class="pills" style="gap:8px"><button type="button" class="btn ghost sm" data-ics="${esc(e.id)}">Calendario del iPhone</button>${g ? `<a class="btn ghost sm" style="text-decoration:none" href="${esc(g)}" target="_blank" rel="noopener">Google Calendar</a>` : ""}</div>
    <span class="hint">Se copia al calendario del móvil. Si luego cambias algo aquí, vuelve a pasarlo.</span></div>`;
}
function openCalendario() {
  cur = { kind: "calendario" };
  if (!esPlus()) { $("#sheet").innerHTML = `<h2>Pasar al calendario</h2>${sinPlus("Pasar al calendario")}<div class="acts"><span></span><button class="btn ghost" data-act="cancel">Cerrar</button></div>`; return $("#ov").classList.add("open"); }
  $("#sheet").innerHTML = `<div class="shbar"><button type="button" class="shx" data-act="cancel" aria-label="Cerrar">✕</button><h2>Pasar al calendario</h2><span></span></div>
    <p class="sub">Copia las actividades de Nido al calendario de tu móvil, con su aviso. ${PLUSTAG}</p>
    <div class="f"><span>¿Qué actividades?</span><div class="pills"><label><input type="radio" name="calQue" value="mias" checked><span>Las mías</span></label><label><input type="radio" name="calQue" value="todas"><span>Todas las de la familia</span></label></div>
    <span class="hint">«Las mías»: las que llevas, recoges o son para ti.</span></div>
    <div class="acts" style="justify-content:flex-start"><button class="btn" data-act="calIos">Calendario del iPhone</button><button class="btn ghost" data-act="calArchivo">Archivo para Google u Outlook</button></div>
    <div class="card" style="margin-top:14px"><b>Cómo se hace</b><div class="sub"><b>iPhone:</b> pulsa el botón y luego «Añadir todo».<br><b>Google Calendar:</b> descarga el archivo y en calendar.google.com ve a Ajustes → Importar. Una sola actividad se añade más fácil desde su ficha («Google Calendar»).<br>El calendario no se actualiza solo: si cambias algo en Nido, vuelve a pasarlo.</div></div>`;
  $("#ov").classList.add("open");
}
function exportarCal() {
  const que = document.querySelector("[name=calQue]:checked")?.value || "mias", u = S.uid;
  const evs = S.events.filter((e) => que === "todas" || [e.resp, e.pick].includes(u) || (e.who || []).includes(u) || (e.notify || []).includes(u)).filter((e) => !e.date || e.date >= today());
  const { texto, n } = icsDe(evs, optsCal());
  if (!n) return toast("No hay actividades con hora para pasar.");
  return entregarIcs(texto, que === "todas" ? "nido-familia.ics" : "nido-mis-actividades.ics");
}

/* ---------- Resumen del día (Plus) ---------- */
function resumenHtml() {
  const m = me(), v = m.resumen || "";
  if (!esPlus()) return `<div class="card row"><div class="grow"><b>Resumen del día</b> ${PLUSTAG}<div class="sub">Cada mañana, lo que tienes hoy.</div></div><button class="btn ghost sm" data-act="plus">Ver</button></div>`;
  return `<div class="card row"><div class="grow"><b>Resumen del día</b> ${PLUSTAG}<div class="sub">Cada mañana te llega lo que tienes hoy: a quién llevas o recoges, tareas y medicinas.</div></div>
    <select id="resumen" style="width:auto">${[["", "No"], ...HORAS_RESUMEN.map((h) => [h, "A las " + h])].map(([x, y]) => `<option value="${x}"${v === x ? " selected" : ""}>${y}</option>`).join("")}</select></div>`;
}
/** Próximo día (desde hoy) en que hay esta actividad. */
function proximaVez(e, desde = today()) {
  if (e.date) return e.date >= desde ? e.date : null;
  for (let i = 0; i < 60; i++) { const f = addDays(desde, i); if (ocurre(e, f)) return f; }
  return null;
}
const fechaMesC = (f) => fechaMes(f);
/** Cambios de un día ya apuntados (de hoy en adelante), con botón para quitarlos. */
function cambiosLista(e, botones = true) {
  const ks = Object.entries(e.turnos || {}).filter(([k]) => k.slice(0, 10) >= today()).sort();
  if (!ks.length) return "";
  return `<div class="cambios"><span class="sub">Cambios ya apuntados:</span>${ks.map(([k, t]) => {
    const f = k.slice(0, 10), rol = k.slice(11), V = ROLES[rol];
    return `<div class="cambiofila"><span>${esc(fechaMesC(f))}: ${V[0]} <b>${t.a ? esc(nm(t.a)) : "falta alguien"}</b>${t.de ? ` (en vez de ${esc(nm(t.de))})` : ""}</span>${botones ? `<button type="button" class="btn ghost sm" data-quitadia="${esc(e.id)}|${f}|${rol}">Quitar</button>` : ""}</div>`;
  }).join("")}</div>`;
}
function openCambioDia(id, f) {
  const e = S.events.find((x) => x.id === id); if (!e) return;
  if (!f || !ocurre(e, f) || f < today()) f = proximaVez(e);
  if (!f) return toast("Esta actividad ya no tiene más días.");
  cur = { kind: "undia", id };
  const sel = (rol) => `<select name="${rol}">${rol === "pick" ? "" : ""}${S.members.map((m) => `<option value="${esc(m.id)}"${m.id === quien(e, f, rol) ? " selected" : ""}>${esc(m.name)}${m.id === e[rol] ? " (como siempre)" : ""}</option>`).join("")}</select>`;
  $("#sheet").innerHTML = `<form id="fDia"><div class="shbar"><button type="button" class="shx" data-act="cancel" aria-label="Cerrar">✕</button><h2>Cambiar un solo día</h2><button class="btn sm">Guardar</button></div>
    <p class="sub"><b>${esc(e.title)}</b>${paraQuien(e) ? " · " + esc(paraQuien(e)) : ""}. Solo cambia el día que elijas: las demás semanas siguen igual.</p>
    <div class="f"><span>¿Qué día?</span><input type="date" name="dia" min="${today()}" value="${f}"><span class="hint">${e.date ? "Es una cita de un solo día." : "Tiene que ser un día que haya " + esc(e.title) + ": " + esc((e.days || []).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DN[d]).join(", ")) + "."}</span></div>
    ${e.resp ? `<div class="f"><span>Quién lo lleva ese día</span>${sel("resp")}</div>` : ""}
    ${e.pick ? `<div class="f"><span>Quién lo recoge ese día</span>${sel("pick")}</div>` : ""}
    <p class="sub">A quien cambia le llega un mensaje, y el aviso de ese día pasa a la persona nueva.</p>
    ${cambiosLista(e)}
    <div class="acts"><button type="button" class="btn ghost" data-act="cancel">Cancelar</button><button class="btn">Guardar cambio</button></div></form>`;
  $("#sheet").scrollTop = 0;
  $("#ov").classList.add("open");
}
/** Reescribe el documento de avisos de una actividad tras cambiar sus turnos (dentro de una transacción). */
function avisosTurnosTx(tx, id, e, turnos) {
  const a = alarmDoc(`events/${id}`, zona(S.fam?.tz), buildSlots("events", e, namesMap()), e.skip || [], cambiosDe({ turnos }, today()));
  const ar = fdoc("alarms", `events_${id}`);
  if (a) tx.set(ar, a); else tx.delete(ar);
}
/** Guarda (o quita, con nuevos = null) el cambio de un día. */
async function guardarDia(id, f, nuevos, rolQuitar) {
  const ref = fdoc("events", id);
  try {
    const msg = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error("Esta actividad ya no existe.");
      const e = { id, ...snap.data() };
      if (!ocurre(e, f)) throw new Error(`Ese día no hay ${e.title}. Elige uno de sus días.`);
      const turnos = { ...(e.turnos || {}) }, frases = [], avisar = new Set();
      const kids = paraQuien(e) ? ` a ${paraQuien(e)}` : "";
      for (const rol of ["resp", "pick"]) {
        const k = tkey(f, rol), base = e[rol] || null, antes_ = quien(e, f, rol);
        let val;
        if (rolQuitar) { if (rol !== rolQuitar || !turnos[k]) continue; val = base; }
        else { if (!(rol in nuevos)) continue; val = nuevos[rol] || null; }
        if (val === antes_ && !(rolQuitar && turnos[k])) continue;
        if (val === base) delete turnos[k]; else turnos[k] = { de: base, a: val, por: S.uid, at: Date.now() };
        frases.push(`${ROLES[rol][0]} ${val ? nm(val) : "nadie"}${base && base !== val ? ` (en vez de ${nm(base)})` : ""}`);
        [base, antes_, val].forEach((x) => x && avisar.add(x));
      }
      if (!frases.length) return "No hay nada que cambiar: ese día ya está así.";
      for (const x of Object.keys(turnos)) if (x.slice(0, 10) < addDays(today(), -7)) delete turnos[x];
      tx.update(ref, { turnos });
      avisosTurnosTx(tx, id, e, turnos);
      const to = [...avisar].filter((x) => x !== S.uid && mem(x) && !mem(x).virtual);
      const texto = `Cambio solo para ${cuandoTxt(f)} (${e.title}${kids}): ${frases.join(" y ")}. Las demás semanas, como siempre.`;
      if (to.length) tx.set(doc(fcol("notices")), { text: texto, to, by: S.uid, at: serverTimestamp(), enviado: false });
      return rolQuitar ? `Quitado: ${cuandoTxt(f)} vuelve a ser como siempre.` : `Apuntado para ${cuandoTxt(f)}: ${frases.join(" y ")}.`;
    });
    toast(msg, 6000);
    return true;
  } catch (x) {
    console.error(x);
    toast(x.code === "unavailable" || x.code === "failed-precondition" ? "Sin conexión: no se ha podido cambiar. Inténtalo de nuevo." : x.message);
    return false;
  }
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
  <div class="sub">${[e.date ? fdate(e.date) : "", e.end ? "Hasta las " + esc(e.end) : "", e.place ? esc(e.place) : ""].filter(Boolean).join(" · ")}${clip(e)}</div>
  <div class="roles">${(e.who || []).filter(mem).length ? "Para " + (e.who || []).filter(mem).map(pp).join("") : ""}${rolTxt("resp")}${rolTxt("pick")}</div>
  ${avisa(e) && avisosTxt(e, f) ? `<div class="sub">Aviso a ${esc(avisosTxt(e, f))}</div>` : ""}${skipped ? "" : turnoBtns(e, f, true)}${skipBtn}</div></div>`;
}
/** «La dio Mamá a las 09:05» (y quién lo corrigió, si alguien lo cambió). */
const horaDe = (x) => (ms(x) ? new Date(ms(x)).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "");
const quienDio = (l) => l.dio || l.by;
const tomaTxt = (l) => `La dio ${nm(quienDio(l))}${l.hora || horaDe(l.at) ? " a las " + (l.hora || horaDe(l.at)) : ""}${l.corr ? ` (corregido por ${nm(l.corr)})` : ""}`;
function medRow(m, t) {
  const k = logKey(m.id, t), l = S.log[k], on = !!l;
  return `<div class="card row ${on ? "done" : ""}"><button class="chk ${on ? "on" : ""}" data-take="${esc(m.id)}|${esc(t)}" aria-label="${on ? "Ver la toma" : "Marcar toma"}">${on ? TICK : ""}</button>
  <div class="t">${esc(t)}</div><div class="grow"><b>${esc(m.name)}</b><div class="sub">${av(m.person)} ${esc(nm(m.person))} · ${esc(m.dose)}${clip(m)}</div>${on ? `<div class="sub dada">${esc(tomaTxt(l))}</div>` : ""}</div></div>`;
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
  <div class="sub">${av(x.by)} ${esc(nm(x.by))} · ${new Date(ms(x.at) || Date.now()).toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" })}${clip(x)}</div></div>`;
}

/* ---------- Hoy: «Lo próximo para ti» y una sola lista por horas ----------
 * Lo que ya está hecho (o la actividad que ya terminó) se sombrea con un fondo más oscuro.
 * Una medicina o tarea cuya hora ya pasó sin marcar NO se sombrea: sale «Sin marcar» para que no se olvide. */
const enTxt = (d) => (d <= 0 ? "ahora" : d < 60 ? `en ${d} min` : `en ${Math.floor(d / 60)} h${d % 60 ? " " + (d % 60) + " min" : ""}`);
const hechaPor = (t) => (t.days?.length ? t.done?.[today()] : Object.values(t.done || {})[0]);
function miProximo() {
  const f = today(), n = nowMin(), uid = S.uid, c = [];
  const noPuedo = (e, rol) => { const t = turno(e, f, rol), V = ROLES[rol]; return t && t.de !== uid
    ? `<button class="btn" data-deshacer="${esc(e.id)}|${f}|${rol}">Ya no puedo ${V[1]}</button>`
    : `<button class="btn" data-nopuedo="${esc(e.id)}|${f}|${rol}">No puedo ${V[1]}</button>`; };
  S.events.filter((e) => ocurre(e, f)).forEach((e) => {
    const para = paraQuien(e);
    if (quien(e, f, "resp") === uid && toMin(e.time) >= n) c.push({ at: toMin(e.time), tit: para ? `Llevar a ${para} · ${e.title}` : `${e.title} · llevas tú`, btn: noPuedo(e, "resp") });
    if (e.end && quien(e, f, "pick") === uid && toMin(e.end) >= n) c.push({ at: toMin(e.end), tit: para ? `Recoger a ${para} · ${e.title}` : `${e.title} · recoges tú`, btn: noPuedo(e, "pick") });
    if ((e.who || []).includes(uid) && quien(e, f, "resp") !== uid && toMin(e.time) >= n) c.push({ at: toMin(e.time), tit: e.title, btn: `<button class="btn" data-edit="event" data-id="${esc(e.id)}">Ver</button>` });
  });
  S.meds.filter((m) => medOn(m) && ((m.notify || []).includes(uid) || m.person === uid)).forEach((m) => times(m).forEach((t) => {
    if (S.log[logKey(m.id, t)] || toMin(t) < n) return;
    c.push({ at: toMin(t), tit: `${m.name}${m.dose ? " " + m.dose : ""} para ${m.person === uid ? "ti" : nm(m.person)}`, btn: `<button class="btn" data-take="${esc(m.id)}|${esc(t)}">Marcar como dada</button>` });
  }));
  S.tasks.filter((t) => t.who === uid && t.time && taskToday(t) && !taskDone(t) && toMin(t.time) >= n).forEach((t) => c.push({ at: toMin(t.time), tit: t.title, btn: `<button class="btn" data-task="${esc(t.id)}">Hecha</button>` }));
  return c.sort((a, b) => a.at - b.at)[0] || null;
}
function heroProximo() {
  const x = miProximo(), avisar = `<button class="btn ghost" data-act="notice" aria-label="Avisar a la familia ahora">Avisar</button>`;
  if (!x) return `<div class="hero prox"><div class="lab">Hola, ${esc(me().name)}</div><div class="tit" style="font-size:22px;margin-top:8px">Hoy ya no te queda nada</div><div class="sub">Lo que te toque llevar, recoger, dar o hacer aparecerá aquí.</div>
    <div class="hb"><button class="btn" data-act="notice">Avisar a la familia ahora</button></div></div>`;
  return `<div class="hero prox"><div class="lab">Lo próximo para ti</div><div class="hora"><b>${esc(fromMin(x.at))}</b><span>${esc(enTxt(x.at - nowMin()))}</span></div>
    <div class="tit">${esc(x.tit)}</div><div class="hb">${x.btn}${avisar}</div></div>`;
}
function hoyItems() {
  const f = today(), n = nowMin(), uid = S.uid, out = [];
  const chip = (sin, tuyo) => (sin ? '<span class="ichip amb">Sin marcar</span>' : tuyo ? '<span class="ichip">Tú</span>' : "");
  S.events.filter(evToday).forEach((e) => {
    const c = CATS[e.cat] || CATS.otro, ini = toMin(e.time), fin = e.end ? toMin(e.end) : ini + 60, skip = (e.skip || []).includes(f);
    const r = quien(e, f, "resp"), pk = quien(e, f, "pick");
    const roles = skip ? ["No se hace hoy"] : [
      ...["resp", "pick"].map((rol) => {
        const q = rol === "resp" ? r : pk, t = turno(e, f, rol);
        if (falta(e, f, rol)) return `<span class="faltatxt">falta quien ${ROLES[rol][2]}</span>`;
        if (t) return `${ROLES[rol][0]} ${q === uid ? "tú" : esc(nm(q))} (solo hoy)`;
        return q === uid && (rol === "resp" || e.end) ? (rol === "resp" ? "llevas tú" : "recoges tú") : "";
      })];
    const yo = roles.includes("llevas tú") && roles.includes("recoges tú") ? ["llevas y recoges tú"] : roles;
    const sub = [esc(paraQuien(e)), e.end ? "hasta las " + esc(e.end) : "", ...(yo === roles ? roles : yo)].filter(Boolean).join(" · ");
    const hecho = skip || n >= fin, tuyo = r === uid || pk === uid || (e.who || []).includes(uid);
    out.push({ t: ini, antes: hecho, hecho, h: `<div class="it${hecho ? " hecho" : ""}${skip ? " skip" : ""}" data-edit="event" data-id="${esc(e.id)}" role="button" tabindex="0"><span class="ih">${esc(e.time)}</span><span class="ibar" style="--k:${c[1]}"></span><span class="ib"><b>${esc(e.title)}</b><span class="is">${sub}${clip(e)}</span></span>${chip(false, tuyo)}</div>` });
  });
  S.meds.filter(medOn).forEach((m) => times(m).forEach((t) => {
    const l = S.log[logKey(m.id, t)], on = !!l, ya = n >= toMin(t);
    const sub = on ? esc(tomaTxt(l)) : `Medicina de ${esc(nm(m.person))}${m.dose ? " · " + esc(m.dose) : ""}`;
    out.push({ t: toMin(t), antes: on || ya, hecho: on, h: `<button class="it${on ? " hecho" : ""}" data-take="${esc(m.id)}|${esc(t)}" aria-label="${esc(m.name)} de las ${esc(t)}: ${on ? "ver la toma" : "marcar como dada"}"><span class="ih">${esc(t)}</span><span class="ibar" style="--k:var(--cMed)"></span><span class="ib"><b>${esc(m.name)}</b><span class="is">${sub}${clip(m)}</span></span>${chip(ya && !on, (m.notify || []).includes(uid) || m.person === uid)}</button>` });
  }));
  S.tasks.filter(taskToday).forEach((t) => {
    const d = taskDone(t), ya = !!t.time && n >= toMin(t.time);
    out.push({ t: t.time ? toMin(t.time) : null, antes: d || ya, hecho: d, h: `<button class="it${d ? " hecho" : ""}" data-task="${esc(t.id)}" aria-label="${esc(t.title)}: ${d ? "desmarcar" : "marcar como hecha"}"><span class="ih">${t.time ? esc(t.time) : ""}</span><span class="ibar" style="--k:var(--cTask)"></span><span class="ib"><b>${esc(t.title)}</b><span class="is">${d ? "Hecha por " + esc(nm(hechaPor(t))) : "Tarea de " + esc(nm(t.who))}</span></span>${chip(ya && !d, t.who === uid)}</button>` });
  });
  return out;
}
function hoyLista() {
  const it = hoyItems(), tl = it.filter((x) => x.t !== null).sort((a, b) => a.t - b.t), sinHora = it.filter((x) => x.t === null);
  let k = tl.findIndex((x) => !x.antes); if (k < 0) k = tl.length;
  const ahora = k > 0 ? `<div class="ahora">Ahora · ${esc(fromMin(nowMin()))}</div>` : "";
  const filas = [...tl.slice(0, k).map((x) => x.h), ahora, ...tl.slice(k).map((x) => x.h), sinHora.length ? '<div class="sinh">Sin hora</div>' : "", ...sinHora.map((x) => x.h)].join("");
  return { html: it.length ? `<div class="lista">${filas}</div>` : '<div class="empty">Nada para hoy en casa.</div>', cuenta: it.length ? `${it.filter((x) => x.hecho).length} de ${it.length} hechas` : "" };
}

const V = {
  hoy() {
    const uid = S.uid;
    const lista = hoyLista();
    const notasHoy = (() => { const p = S.notes.filter((x) => x.pinned).sort((a, b) => ms(b.at) - ms(a.at)); return p.length ? p : [...S.notes].sort((a, b) => ms(b.at) - ms(a.at)).slice(0, 2); })();
    const recent = S.notices.filter((x) => Date.now() - ms(x.at) < 864e5 && ((x.to || []).includes(uid) || x.by === uid));
    const avisoPlus = plus().motivo === "prueba" && !lsGet("nido.plusVisto") ? `<div class="card plusbox"><b>Estás probando Nido con Plus incluido</b> ${PLUSTAG}<div class="sub">Lo marcado con PLUS (fotos, pasar al calendario, segundo aviso y resumen del día) no estará en la versión gratuita. Todo lo demás seguirá siendo gratis.</div>
      <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" data-act="plus">Ver qué incluye</button><button class="btn ghost sm" data-act="plusVisto">Entendido</button></div></div>` : "";
    return `${viewEspera()}${viewSolicitudes()}${avisoPlus}${pushBlocked() ? `<div class="card"><b>Los avisos están bloqueados en este móvil</b><div class="sub">Sin ellos no te llegarán los recordatorios. Actívalos en Ajustes del móvil → Notificaciones → Nido (o en el candado de la barra del navegador).</div></div>` : ""}
    ${heroProximo()}
    ${recent.length ? `<div class="sec"><h2>Mensajes de hoy</h2></div>` + recent.map((x) => `<div class="card notice">${av(x.by)} <b>${esc(nm(x.by))}</b>: ${esc(x.text)} <span class="sub">· ${new Date(ms(x.at)).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}</span></div>`).join("") : ""}
    ${faltasProximas().map(({ e, f, rol }) => { const t = turno(e, f, rol); return `<div class="card hueco"><b class="faltah">${esc(faltaTxt(e, rol))}</b><div class="sub">${esc(e.title)} · ${esc(cuandoTxt(f))} a las ${esc(horaRol(e, rol))}${t?.de ? " · " + esc(nm(t.de)) + " no puede" : ""}</div>${turnoBtns(e, f)}</div>`; }).join("")}
    ${festivoBand(today()) ? festivoBand(today()).replace("<b>", "<b>Hoy · ") : ""}
    ${avisoCompraFestivo()}
    ${esDiaCompra(today()) ? `<div class="card row" data-tab="compra" role="button" tabindex="0" style="cursor:pointer"><div class="grow"><b>Hoy toca hacer la compra</b><div class="sub">${((n) => n + (n === 1 ? " producto" : " productos"))(S.shop.filter((x) => !x.done).length)} en la lista · aviso a las ${esc(S.shopPlan.time || "10:00")}</div></div><span class="btn sm">Ver lista</span></div>` : ""}
    <div class="sec"><h2>Hoy en casa</h2>${lista.cuenta ? `<span class="sub">${lista.cuenta}</span>` : ""}</div>
    ${lista.html}
    <div class="sec"><h2>Notas</h2><span class="secb">${S.notes.length ? `<button class="btn ghost sm" data-act="notas">Ver todas (${S.notes.length})</button>` : ""}<button class="btn ghost sm" data-new="note">Añadir</button></span></div>
    ${notasHoy.map(noteRow).join("") || '<div class="empty">Apunta lo especial de esta semana: excursiones, cumpleaños, recados…</div>'}`;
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
      <div class="sub">${esc(m.dose)} · ${esc(times(m).join(", "))} · ${esc(daysTxt(m.days))}${m.until ? " · hasta " + fdate(m.until) : ""}</div>${antes(m, "aviso") >= 0 && (m.notify || []).length ? `<div class="sub">Aviso ${esc(avisoTxt(antes(m, "aviso")))} a ${esc(nameList(m.notify))}</div>` : ""}</div></div>
      ${medOn(m) ? `<div class="tomas">${times(m).map((t) => { const l = S.log[logKey(m.id, t)]; return `<button class="btn sm ${l ? "okb" : "ghost"}" data-take="${esc(m.id)}|${esc(t)}">${esc(t)} · ${l ? esc(nm(quienDio(l))) + " " + esc(l.hora || horaDe(l.at)) : "pendiente"}</button>`; }).join("")}</div>` : ""}</div>`).join("") || '<div class="empty">Sin medicamentos apuntados.</div>'}`;
  },
  familia() {
    const link = `${location.origin}/unirse/${S.fam.code}`;
    const fams = S.U?.families || [];
    const m = me();
    return `${viewSolicitudes()}<div class="hero"><div>Código del grupo</div><code class="code">${esc(S.fam.code)}</code><div class="sub" style="word-break:break-all">${esc(link)}</div>
      <div class="sub" style="margin-top:6px">Quien entre con este código tendrá que esperar a que un administrador le acepte. Para alguien concreto es mejor su enlace personal (abajo, en «Invitar»).</div>
      <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><a class="btn" style="text-decoration:none" href="https://wa.me/?text=${encodeURIComponent(inviteText())}" target="_blank" rel="noopener">Enviar por WhatsApp</a><button class="btn ghost" data-act="share">Compartir</button>
      ${isAdmin() ? '<button class="btn ghost sm" data-act="rotate">Cambiar código</button>' : ""}</div></div>
    <div class="sec"><h2>Miembros</h2><button class="btn ghost sm" data-new="member">Añadir persona</button></div>
    ${S.members.map((x) => `<div class="card"><div class="row"><div class="row grow" data-edit="member" data-id="${esc(x.id)}" role="button" tabindex="0">${av(x.id)}<div class="grow" style="margin-left:8px"><b>${esc(x.name)}</b><div class="sub">${esc([x.role, x.virtual && "aún no ha entrado", x.admin && "administra"].filter(Boolean).join(" · "))}</div></div></div>${x.id === S.uid ? '<span class="tag" style="--c:var(--ink);color:var(--bg)">Tú</span>' : ""}</div>${x.virtual && x.id !== S.uid ? invitarHtml(x) : ""}</div>`).join("")}
    <p class="sub">Cada persona que aún no ha entrado tiene su enlace personal: sirve una sola vez, caduca a los ${INV_DIAS} días y al abrirlo entra directamente como ella, con su agenda y sus tareas. Si alguien no tiene móvil (un niño pequeño), no le mandes nada: sigue saliendo en la agenda y en las tareas para que los demás lo veáis.</p>
    <div class="sec"><h2>Contactos importantes</h2><button class="btn ghost sm" data-new="contact">Añadir</button></div>
    ${S.contacts.map((c) => `<div class="card row"><div class="grow" data-edit="contact" data-id="${esc(c.id)}" role="button" tabindex="0"><b>${esc(c.name)}</b><div class="sub">${esc(c.tag)}${c.phone ? " · " + esc(c.phone) : ""}</div></div>${c.phone ? `<a class="btn sm" style="text-decoration:none" href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}">Llamar</a>` : ""}</div>`).join("") || '<div class="empty">Colegio, pediatra, entrenador, vecina con llaves…</div>'}
`;
  },
};
/** Botones del enlace personal de alguien que aún no ha entrado. */
function invitarHtml(x) {
  if (!isAdmin()) return `<div class="sub" style="margin-top:6px">${enlaceVivo(x) ? "Tiene enlace personal." : "Aún sin enlace."} Su enlace lo manda quien administra el grupo.</div>`;
  if (!enlaceVivo(x)) return `<div class="invita"><span class="sub">${x.code ? "Su enlace ha caducado o es antiguo." : "Aún no tiene enlace."}</span><button class="btn sm" data-enlace="${esc(x.id)}">Crear enlace</button></div>`;
  return `<div class="invita"><span class="sub">Enlace de un solo uso, válido hasta el ${esc(hastaTxt(x))}.</span>
    <a class="btn sm" style="text-decoration:none" href="${esc(wa(personalText(x)))}" target="_blank" rel="noopener">Invitar por WhatsApp</a>
    <button class="btn ghost sm" data-enlace="${esc(x.id)}">Crear uno nuevo</button><button class="btn ghost sm" data-anular="${esc(x.id)}">Anular</button></div>`;
}
const inviteText = () => `¡Únete a «${S.fam.name}» en Nido! Ahí tenemos la agenda, las tareas, la lista de la compra y los avisos de casa: ${location.origin}/unirse/${S.fam.code} (código ${S.fam.code})`;

/* ---------- Formularios ---------- */
const SPEC = {
  event: ["Actividad", "events", [["title", "text", "Nombre", "Fútbol, recoger del cole, dentista…"], ["cat", "sel", "Tipo", Object.entries(CATS).map(([k, v]) => [k, v[0]])], ["when", "when", "¿Cuándo?"], ["time", "time", "Hora de inicio"], ["end", "time", "Hora de fin", "Hace falta si alguien tiene que recogerle"], ["who", "multi", "¿Para quién es?", "Carlos, Lucía…"], ["resp", "member", "Quién lo lleva", "Le llega el aviso antes de la hora de inicio"], ["pick", "member", "Quién lo recoge", "Le llega el aviso antes de la hora de fin. Puede ser otra persona"], ["place", "text", "Lugar"], ["avisoR", "alert", "Aviso a quien lleva", "Antes de la hora de inicio"], ["avisoP", "alert", "Aviso a quien recoge", "Antes de la hora de fin"], ["notify", "multi", "Avisar también a (opcional)", "Les llega el aviso a la vez que a quien lleva"]]],
  task: ["Tarea", "tasks", [["title", "text", "Tarea"], ["who", "member", "Responsable"], ["days", "days", "Se repite", "Déjalo vacío si es una sola vez"], ["date", "date", "Fecha, si es una vez"], ["time", "time", "Hora (opcional)", "Si pones hora, avisa al responsable"], ["aviso", "alert", "Aviso"]]],
  shop: ["Producto", "shop", [["name", "text", "Producto"], ["qty", "text", "Cantidad"], ["cat", "sel", "Sección", SHOPC.map((c) => [c, c])]]],
  med: ["Medicamento", "meds", [["name", "text", "Medicamento"], ["dose", "text", "Dosis", "Tal como indique la receta o el médico"], ["person", "member", "Para quién"], ["times", "text", "Horas", "Separadas por comas, por ejemplo 08:00, 20:00"], ["days", "days", "Qué días"], ["until", "date", "Hasta (opcional)"], ["aviso", "alert", "Aviso"], ["notify", "multi", "A quién avisar", "Si no marcas a nadie, no avisa."]]],
  note: ["Nota", "notes", [["text", "area", "Nota"], ["pinned", "check", "Fijar en Hoy", "Las fijadas salen siempre en Hoy; si no hay ninguna, salen las dos últimas"]]],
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
  else if (type === "alert2") h = `<select name="${k}">${[[-1, "No"], ...OPC_AVISO.map((x) => [x, avisoTxt(x)[0].toUpperCase() + avisoTxt(x).slice(1)])].map(([x, y]) => `<option value="${x}"${+v === x ? " selected" : ""}>${y}</option>`).join("")}</select>`;
  else if (type === "alert") h = `<select name="${k}">${[...OPC_AVISO.map((x) => [x, avisoTxt(x)[0].toUpperCase() + avisoTxt(x).slice(1)]), [-1, "No avisar"]].map(([x, y]) => `<option value="${x}"${+v === x ? " selected" : ""}>${y}</option>`).join("")}</select>`;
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
  return `<div class="f"><span>${esc(label)}${type === "alert2" ? " " + PLUSTAG : ""}</span>${h}${type !== "sel" ? hint : ""}</div>`;
}
function openForm(kind, id) {
  const [title, coll, fields0] = SPEC[kind];
  // Segundo aviso (Plus): detrás del último aviso
  const fields = [...fields0];
  if (esPlus() && ["event", "task", "med"].includes(kind)) { const i = fields.map((f) => f[1]).lastIndexOf("alert"); fields.splice(i + 1, 0, ["aviso2", "alert2", "Segundo aviso", kind === "event" ? "Otro aviso más para quien lleva y quien recoge. Por ejemplo: el día antes." : "Otro aviso más. Por ejemplo: el día antes."]); }
  const it = id ? S[coll].find((x) => x.id === id) : null;
  const all = S.members.filter((m) => !m.virtual).map((m) => m.id);
  const def = { event: { cat: "extra", days: [dow()], time: "17:00", alert: LEAD, notify: [], resp: S.uid, pick: "" }, task: { who: S.uid, days: [], alert: LEAD }, shop: { cat: lsGet("nido.shopcat") || SHOPC[0] }, med: { days: ORDER, alert: LEAD, notify: [S.uid], times: "09:00" }, note: {}, contact: {}, member: { color: COLORS[S.members.length % COLORS.length] } }[kind];
  let v = kind === "member" ? { ...(it || def), adulto: (it || def).adulto !== false } : it || def;
  // Antelación de cada aviso (lo que ya existía, sin el campo nuevo, sale como estaba: 30 min o «No avisar»)
  if (kind === "event") v = { ...v, avisoR: antes(v, "avisoR"), avisoP: antes(v, "avisoP") };
  if (kind === "task" || kind === "med") v = { ...v, aviso: antes(v, "aviso") };
  if (["event", "task", "med"].includes(kind)) v = { ...v, aviso2: segundo(v) };
  cur = { kind, coll, fields, id };
  const canDel = it && (kind !== "member" || (isAdmin() && id !== S.uid) || (it.virtual));
  const extra = kind === "member" && it && isAdmin() && id !== S.uid && !it.virtual ? `<div class="f"><span>Administrador</span><div class="pills"><label><input type="checkbox" name="admin"${it.admin ? " checked" : ""}><span>Puede gestionar el grupo</span></label></div></div>` : "";
  const note = fields.some((f) => f[1] === "multi") && S.members.some((m) => m.virtual) ? '<p class="sub">* Sin móvil: no recibe avisos.</p>' : "";
  // Cambiar quién lleva o recoge un solo día (sin tocar las demás semanas)
  const unDia = kind === "event" && it && !it.date && (it.resp || it.pick) ? `<div class="card undia"><b>¿Solo un día cambia quién lleva o recoge?</b><div class="sub">Por ejemplo: este miércoles recoge Mamá. Las demás semanas siguen igual.</div>
    <button type="button" class="btn sm" data-undia="${esc(it.id)}" style="margin-top:8px">Cambiar un día</button>${cambiosLista(it, false)}</div>` : "";
  const hoyBtns = kind === "event" && it && ocurre(it, today()) ? turnoBtns(it, today()) : "";
  const hoyCard = hoyBtns ? `<div class="card undia"><b>Hoy</b><div class="sub">${esc(paraQuien(it) || it.title)} · ${esc(it.time)}${it.end ? "–" + esc(it.end) : ""}</div>${hoyBtns}</div>` : "";
  $("#sheet").innerHTML = `<form id="frm"><div class="shbar"><button type="button" class="shx" data-act="cancel" aria-label="Cerrar sin guardar">✕</button><h2>${it ? "Editar" : "Nuevo"}: ${title.toLowerCase()}</h2><button class="btn sm">Guardar</button></div>
  ${hoyCard}${unDia}${fields.map((f) => field(f, f[1] === "when" ? v : v[f[0]])).join("")}${extra}${note}${fotosHtml(coll, it?.id)}${kind === "event" && it ? calHtml(it) : ""}
  <div class="acts">${canDel ? '<button type="button" class="btn ghost" data-act="del">Borrar</button>' : "<span></span>"}<span style="display:flex;gap:8px"><button type="button" class="btn ghost" data-act="cancel">Cancelar</button><button class="btn">Guardar</button></span></div></form>`;
  $("#sheet").scrollTop = 0;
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

/** Marca una toma con una transacción: si otra persona la acaba de marcar, avisa en vez de marcarla dos veces. */
async function marcarToma(m, t) {
  const k = logKey(m.id, t), ref = fdoc("log", k), hora = fromMin(nowMin());
  try {
    const ya = await runTransaction(db, async (tx) => {
      const s = await tx.get(ref);
      if (s.exists()) return s.data();
      tx.set(ref, { med: m.id, date: today(), time: t, by: S.uid, dio: S.uid, hora, at: serverTimestamp() });
      return null;
    });
    if (ya) { S.log[k] = ya; return openToma(m, t, "repetida"); }
    toast(`Apuntado: ${m.name} de las ${t}, dada a las ${hora}.`);
  } catch (x) { console.error(x); toast(x.code === "unavailable" ? "Sin conexión: no se ha podido apuntar. Inténtalo de nuevo." : "No se pudo guardar (" + (x.code || x.message) + ")"); }
}
/** Hoja de una toma. modo: "pronto" (aún no toca), "repetida" (alguien la marcó a la vez) o ver/corregir. */
function openToma(m, t, modo = "") {
  cur = { kind: "toma", m, t };
  const l = S.log[logKey(m.id, t)];
  const cab = `<h2>${esc(m.name)} · ${esc(t)}</h2><p class="sub">${av(m.person)} Para ${esc(nm(m.person))} · ${esc(m.dose)}</p>`;
  if (modo === "pronto" && !l) {
    $("#sheet").innerHTML = `${cab}<div class="card warn"><b>Esta toma es de las ${esc(t)} y son las ${esc(fromMin(nowMin()))}.</b><div class="sub">¿Seguro que ya la has dado? Si no, espera a su hora para no repetirla.</div></div>
      <div class="acts"><button class="btn ghost" data-act="cancel">Aún no</button><button class="btn" data-act="tomaSi">Sí, ya la he dado</button></div>`;
  } else if (l) {
    $("#sheet").innerHTML = `${cab}${modo === "repetida" ? `<div class="card warn"><b>Ojo: esta toma ya estaba dada.</b><div class="sub">No la des otra vez. ${esc(tomaTxt(l))}.</div></div>` : `<div class="card ok"><b>${esc(tomaTxt(l))}</b></div>`}
      <form id="fToma"><h3 class="sh">¿Hay un error? Corrígelo</h3>
      <div class="f"><span>Quién la dio</span><select name="dio">${S.members.map((x) => `<option value="${esc(x.id)}"${x.id === quienDio(l) ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select></div>
      <div class="f"><span>A qué hora</span><input type="time" name="hora" value="${esc(l.hora || horaDe(l.at))}"></div>
      <div class="acts"><button type="button" class="btn ghost" data-act="tomaQuitar">No se ha dado: quitar</button><button class="btn">Guardar corrección</button></div></form>
      <div class="acts"><span></span><button class="btn ghost" data-act="cancel">Cerrar</button></div>`;
  } else return closeForm();
  $("#ov").classList.add("open");
}
function openNotas() {
  cur = { kind: "notas" };
  const ns = [...S.notes].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || ms(b.at) - ms(a.at));
  $("#sheet").innerHTML = `<h2>Notas de la familia</h2>${ns.map(noteRow).join("") || '<div class="empty">Sin notas. Apunta lo especial de esta semana: excursiones, cumpleaños, recados…</div>'}
    <div class="acts"><button class="btn ghost" data-act="cancel">Cerrar</button><button class="btn" data-new="note">Añadir nota</button></div>`;
  $("#ov").classList.add("open");
}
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
  const prox = []; for (let i = 0; i <= 120 && prox.length < 6; i++) { const f = addDays(today(), i); const x = festivoDe(f, region(), []); if (x) prox.push([f, x.name]); }
  const [com, zon] = partes(region());
  const zonaSel = ZONAS[com] ? `<div class="f"><span>${com === "ES-CN" ? "Isla" : "Zona"}</span><select id="zona">${com === "ES-CN" && !zon ? '<option value="" selected>Elige tu isla…</option>' : ""}${Object.entries(ZONAS[com]).map(([k, v]) => `<option value="${k}"${zon === k ? " selected" : ""}>${esc(v)}</option>`).join("")}</select>${com === "ES-CN" ? '<span class="hint">Cada isla tiene su propia fiesta insular.</span>' : '<span class="hint">En Arán el Lunes de Pascua se cambia por el 17 de junio.</span>'}</div>` : "";
  $("#sheet").innerHTML = `<h2>Festivos y días sin cole</h2>
    ${isAdmin() ? `<div class="f"><span>Comunidad (festivos oficiales)</span><select id="region">${Object.entries(COMUNIDADES).sort((a, b) => a[1].localeCompare(b[1], "es")).map(([k, v]) => `<option value="${k}"${com === k ? " selected" : ""}>${esc(v)}</option>`).join("")}<option value=""${!region() ? " selected" : ""}>Ninguna (solo los que añadáis)</option></select></div>${zonaSel}`
      : `<div class="f"><span>Comunidad (festivos oficiales)</span><b>${esc(nombreRegion(region()))}</b><span class="hint">La elige quien administra el grupo.</span></div>`}
    ${faltaZona(region()) ? '<div class="card warn"><b>Falta elegir la isla</b><div class="sub">Sin ella no sale vuestra fiesta insular.</div></div>' : ""}
    <div class="sub">Calendario oficial de 2027 (BOE de 13 de octubre de 2026).</div>
    ${prox.length ? `<div class="sub" style="margin-top:6px">Próximos: ${prox.map(([f, n]) => esc(fechaMes(f)) + " (" + esc(n) + ")").join(" · ")}</div>` : ""}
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
  const m = me(), fams = S.U?.families || [], th = colorElegido();
  $("#sheet").innerHTML = `<h2>Ajustes</h2>
    <div class="card row"><div class="row grow" data-act="profile" role="button" tabindex="0">${av(S.uid)}<div class="grow" style="margin-left:8px"><b>${esc(m.name)}</b><div class="sub">Tu perfil: nombre, rol y color</div></div></div><button class="btn ghost sm" data-act="profile">Editar</button></div>
    <div class="card row plusbox"><div class="grow"><b>Nido Plus</b> ${PLUSTAG}<div class="sub">${esc(plusEstadoTxt())}</div></div><button class="btn sm" data-act="plus">Ver</button></div>
    <h3 class="sh">Apariencia</h3>
    <div class="pills" role="radiogroup" aria-label="Color de la app">${[["", "Automático", "linear-gradient(90deg,#0f6e66 50%,#1c2840 50%)"], ["calma", "Calma", "#0f6e66"], ["noche", "Noche", "#1c2840"], ["pizarra", "Pizarra", "#ffd23f"]].map(([v, l, c]) => `<label><input type="radio" name="theme" value="${v}"${th === v ? " checked" : ""}><span><i class="mues" style="background:${c}"></i>${l}</span></label>`).join("")}</div>
    <div class="sub" style="margin-top:6px">Automático usa Calma de día y Noche si tu móvil está en modo oscuro.</div>
    <h3 class="sh">Este móvil</h3>
    <div class="card row"><div class="grow"><b>Avisos</b><div class="sub">${pushOn() ? "Activados." : pushBlocked() ? "Bloqueados: actívalos en los ajustes del móvil." : "Pendientes de permiso."}${m.muted ? " En silencio dentro de Nido." : ""}</div></div>${pushOn() ? `<button class="btn ghost sm" data-act="mute">${m.muted ? "Quitar silencio" : "Silenciar"}</button>` : pushBlocked() ? "" : '<button class="btn sm" data-act="push">Activar</button>'}</div>
    ${!standalone ? `<div class="card row"><div class="grow"><b>Instalar Nido</b><div class="sub">Tenla como app en tu pantalla de inicio.</div></div><button class="btn sm" data-act="install">Instalar</button></div>` : ""}
    <div class="card row"><div class="grow"><b>Tu cuenta</b><div class="sub">${S.user.isAnonymous ? "Sin guardar: vincúlala con Google para no perderla al cambiar de móvil." : "Guardada con " + esc(S.user.email || "Google") + "."}</div></div>${S.user.isAnonymous ? '<button class="btn sm" data-act="google">Vincular</button>' : ""}</div>
    <h3 class="sh">Calendario</h3>
    <div class="card row"><div class="grow"><b>Festivos y días sin cole</b><div class="sub">${esc(nombreRegion(region()))} · ${S.propios.length} añadidos por vosotros</div></div><button class="btn sm" data-act="festivos">Ver</button></div>
    <div class="card row"><div class="grow"><b>Pasar al calendario del móvil</b> ${PLUSTAG}<div class="sub">iPhone, Google u Outlook.</div></div><button class="btn sm" data-act="calendario">Ver</button></div>
    ${resumenHtml()}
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
    else if (type === "alert" || type === "alert2") o[k] = +f.elements[k].value;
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
  if (a === "notas") return openNotas();
  if (a === "plus") return openPlus();
  if (a === "plusVisto") { lsSet("nido.plusVisto", "1"); return render(); }
  if (a === "calendario") return openCalendario();
  if (a === "calIos" || a === "calArchivo") return exportarCal();
  if (a === "tomaSi") { const { m, t } = cur; closeForm(); return marcarToma(m, t); }
  if (a === "tomaQuitar") {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "¿Seguro? Pulsa otra vez"; return; }
    const { m, t } = cur; closeForm();
    return run(deleteDoc(fdoc("log", logKey(m.id, t))), `Quitada: ${m.name} de las ${t} queda pendiente.`);
  }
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
  if (a === "google" && DEMO) return toast("En la demo no hace falta cuenta.");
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
  if (a === "esperaMirar") return comprobarEspera(true);
  if (a === "rotate") {
    const code = genCode(), old = S.fam.code, bt = writeBatch(db);
    bt.update(doc(db, "families", S.fid), { code });
    bt.set(doc(db, "invites", code), { familyId: S.fid, createdBy: S.uid, famName: S.fam.name });
    bt.delete(doc(db, "invites", old));
    return run(bt.commit(), "Código nuevo. El anterior ya no sirve.");
  }
  if (a === "clrShop") { const d = S.shop.filter((x) => x.done), bt = writeBatch(db); d.forEach((x) => bt.delete(fdoc("shop", x.id))); return run(bt.commit(), d.length + (d.length > 1 ? " productos quitados" : " producto quitado") + " de la lista."); }
  if (a === "untick") { const bt = writeBatch(db); S.shop.filter((x) => x.done).forEach((x) => bt.update(fdoc("shop", x.id), { done: false, doneBy: null })); return run(bt.commit()); }
  if (a === "newFam" || a === "joinFam") { closeForm(); welcomeMode = a === "newFam" ? "create" : "join"; pendingClaim = null; render(); subir(); return; }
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
    if (it?.nfotos > 0) borrarFotosDe(coll, id);
    return run(bt.commit(), "Borrado.");
  }
}

document.addEventListener("click", (e) => {
  const vb = e.target.closest("[data-visor]");
  if (vb) {
    if (vb.dataset.visor === "cerrar") return $("#visor")?.remove();
    if (vb.dataset.sure !== "1") { vb.dataset.sure = "1"; vb.textContent = "¿Borrar? Pulsa otra vez"; return; }
    return borrarFoto(vb.dataset.id, vb.dataset.ref);
  }
  if (e.target.closest("#visor")) return;
  if (e.target.closest("#fam")) return openGroups();
  const b = e.target.closest("button,[data-edit],[data-new],[data-act],[data-tab]");
  if (!b) return;
  if (b.dataset.tab) { tab = b.dataset.tab; try { history.replaceState(null, "", "#" + tab); } catch (_) {} render(); subir(); return; }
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
    const enFicha = !!b.closest("#sheet");
    return cambiarTurno(accion, id, f, rol).then(() => { if (enFicha && cur) closeForm(); });
  }
  if (b.dataset.esperaNo) return cancelarEspera(b.dataset.esperaNo);
  if (b.dataset.undia) return openCambioDia(b.dataset.undia, b.dataset.f);
  if (b.dataset.foto) return verFoto(b.dataset.foto);
  if (b.dataset.ics) {
    const e = S.events.find((x) => x.id === b.dataset.ics); if (!e) return;
    const { texto, n } = icsDe([e], optsCal());
    return n ? entregarIcs(texto, (e.title || "actividad").replace(/[^\p{L}\p{N} _-]/gu, "").trim().replace(/\s+/g, "-").toLowerCase() + ".ics") : toast("Ponle hora para poder pasarla al calendario.");
  }
  if (b.dataset.quitadia) {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "¿Quitar? Pulsa otra vez"; return; }
    const [id, f, rol] = b.dataset.quitadia.split("|");
    return guardarDia(id, f, null, rol).then((ok) => ok && openCambioDia(id, f));
  }
  if (b.dataset.enlace) {
    const x = mem(b.dataset.enlace); if (!x) return;
    const bt = writeBatch(db), campos = invitarOps(bt, S.fid, x.id, x);
    bt.update(fdoc("members", x.id), campos);
    return run(bt.commit(), "Enlace nuevo creado. El anterior ya no sirve.");
  }
  if (b.dataset.anular) {
    if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "¿Anular? Pulsa otra vez"; return; }
    const x = mem(b.dataset.anular); if (!x) return;
    const bt = writeBatch(db);
    if (x.code) bt.delete(doc(db, "invites", x.code));
    bt.update(fdoc("members", x.id), { code: deleteField(), codeExp: deleteField() });
    return run(bt.commit(), "Enlace anulado: ya no sirve para entrar.");
  }
  if (b.dataset.aceptar || b.dataset.rechazar) {
    const uid = b.dataset.aceptar || b.dataset.rechazar, x = S.solicitudes.find((y) => y.id === uid); if (!x) return;
    if (b.dataset.rechazar && b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "¿Rechazar? Pulsa otra vez"; return; }
    b.disabled = true;
    const bt = writeBatch(db);
    if (b.dataset.aceptar) bt.set(fdoc("members", uid), { name: String(x.name || "Sin nombre").slice(0, 40), color: x.color || COLORS[0], role: "", admin: false, virtual: false, joinCode: x.joinCode || "", aceptadoPor: S.uid, joinedAt: serverTimestamp() });
    bt.delete(fdoc("solicitudes", uid));
    return run(bt.commit(), b.dataset.aceptar ? `${x.name} ya está dentro.` : "Rechazada. No podrá entrar con esta solicitud.");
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
    const [mid, t] = b.dataset.take.split("|"); const m = S.meds.find((x) => x.id === mid); if (!m) return;
    if (S.log[logKey(mid, t)]) return openToma(m, t); // ya está dada: ver, corregir o quitar
    if (toMin(t) - nowMin() > 120) return openToma(m, t, "pronto"); // aún faltan más de 2 h: se pregunta antes
    return marcarToma(m, t);
  }
  if (b.dataset.edit) return openForm(b.dataset.edit, b.dataset.id);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && cur) closeForm();
  if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-edit][role=button]")) { e.preventDefault(); e.target.click(); }
  if (e.key === "Enter" && (e.target.id === "pName" || e.target.id === "pRole")) { e.preventDefault(); addDraftPerson(); }
});
$("#ov").addEventListener("click", (e) => { if (e.target.id === "ov") closeForm(); });
// Fichas: la barra de arriba (✕ y Guardar) va fuera de la zona que se desliza, así nunca se mueve.
// Cada vez que se cambia el contenido de la ficha, se separa: barra arriba + cuerpo que se desliza.
{
  const sh = $("#sheet");
  const armar = () => {
    obs.disconnect();
    if (!sh.querySelector(":scope > .shbody")) {
      const body = document.createElement("div"); body.className = "shbody";
      while (sh.firstChild) body.appendChild(sh.firstChild);
      sh.appendChild(body);
      const bar = body.querySelector(".shbar");
      if (bar) {
        const f = bar.closest("form");
        if (f) { if (!f.id) f.id = "f" + Date.now(); bar.querySelectorAll("button:not([type=button])").forEach((x) => x.setAttribute("form", f.id)); }
        sh.insertBefore(bar, body);
      }
    }
    obs.observe(sh, { childList: true });
  };
  const obs = new MutationObserver(armar);
  obs.observe(sh, { childList: true });
  // iPhone: que el texto no «rebote» al llegar arriba o abajo del todo, y que la barra no se pueda arrastrar.
  // Los iPhone nuevos ya lo hacen con el estilo (overscroll-behavior); esto es para los que no lo entienden.
  let y0 = 0;
  sh.addEventListener("touchstart", (e) => { y0 = e.touches[0].clientY; }, { passive: true });
  sh.addEventListener("touchmove", (e) => {
    const zona = e.target.closest(".shbody");
    if (!zona) return e.preventDefault(); // la barra de arriba no se mueve
    if (e.target.closest("textarea")) return;
    const dy = e.touches[0].clientY - y0, arriba = zona.scrollTop <= 0, abajo = zona.scrollTop + zona.clientHeight >= zona.scrollHeight - 1;
    if ((arriba && dy > 0) || (abajo && dy < 0) || zona.scrollHeight <= zona.clientHeight) e.preventDefault();
  }, { passive: false });
  // Igual en las pestañas: solo se desliza el contenido; arriba y abajo del todo no rebota,
  // y la cabecera y la barra de abajo no arrastran la página.
  const mn = document.querySelector("main");
  let my0 = 0, mx0 = 0;
  mn.addEventListener("touchstart", (e) => { my0 = e.touches[0].clientY; mx0 = e.touches[0].clientX; }, { passive: true });
  mn.addEventListener("touchmove", (e) => {
    if (e.touches.length > 1) return;
    const dy = e.touches[0].clientY - my0, dx = e.touches[0].clientX - mx0;
    if (Math.abs(dx) > Math.abs(dy)) return; // deslizar de lado (listas horizontales) sí
    if (e.target.closest("textarea, .hscroll")) return;
    const arriba = mn.scrollTop <= 0, abajo = mn.scrollTop + mn.clientHeight >= mn.scrollHeight - 1;
    if ((arriba && dy > 0) || (abajo && dy < 0)) e.preventDefault();
  }, { passive: false });
  for (const fijo of ["#hdr", "#nav"]) document.querySelector(fijo).addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });
  // Fuera de la ficha (el fondo oscuro) tampoco se mueve la página de detrás
  $("#ov").addEventListener("touchmove", (e) => { if (!e.target.closest("#sheet")) e.preventDefault(); }, { passive: false });
}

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
  if (f.id === "fDia") {
    const { id } = cur, el = f.elements, dia = el.dia.value, nuevos = {};
    if (!dia) return toast("Elige el día.");
    if (dia < today()) return toast("Elige hoy o un día que aún no haya pasado.");
    if (el.resp) nuevos.resp = el.resp.value;
    if (el.pick) nuevos.pick = el.pick.value;
    if (await guardarDia(id, dia, nuevos)) closeForm();
    return;
  }
  if (f.id === "fToma") {
    const { m, t } = cur, hora = f.elements.hora.value, dio = f.elements.dio.value;
    if (!/^\d{2}:\d{2}$/.test(hora)) return toast("Pon la hora a la que se dio.");
    closeForm();
    return run(updateDoc(fdoc("log", logKey(m.id, t)), { dio, hora, corr: S.uid, corrAt: serverTimestamp() }), "Corregido. Todos lo ven ya.");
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
    // «alert» dice si hay algún aviso (lo entienden también las versiones anteriores de la app)
    if (kind === "event") o.alert = o.avisoR >= 0 || o.avisoP >= 0 ? LEAD : -1;
    if (kind === "task" || kind === "med") o.alert = o.aviso >= 0 ? LEAD : -1;
    closeForm();
    if (kind === "member" && !id) { const bt = writeBatch(db); addPersonOps(bt, S.fid, o, isAdmin()); return run(bt.commit(), isAdmin() ? "Añadido. Pulsa «Invitar por WhatsApp» para mandarle su enlace." : "Añadido."); }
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
  if (e.target.id === "fotoIn") { const fs = e.target.files; subirFotos(fs); return; }
  if (e.target.id === "resumen") {
    const v = e.target.value;
    return run(updateDoc(fdoc("members", S.uid), { resumen: v, resumenKey: v ? `${zona(S.fam?.tz)}|${v}` : deleteField() }), v ? `Listo: cada mañana a las ${v} te llegará tu resumen (si ese día tienes algo).` : "Resumen del día quitado.");
  }
  if (e.target.name === "dia" && e.target.form?.id === "fDia") {
    const ev = S.events.find((x) => x.id === cur?.id);
    if (ev && !ocurre(ev, e.target.value)) { toast(`Ese día no hay ${ev.title}.`); return openCambioDia(cur.id); }
    return openCambioDia(cur.id, e.target.value);
  }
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
  if (e.target.name === "theme") { try { localStorage.setItem("nido.color", e.target.value); localStorage.removeItem("nido.theme"); } catch (_) {} applyTheme(); }
  if (e.target.id === "filt") { filt = e.target.value; render(); }
  if (e.target.id === "region" || e.target.id === "zona") {
    const c = $("#region").value, z = e.target.id === "zona" ? e.target.value : "";
    const r = c && z ? `${c}-${z}` : c;
    run(updateDoc(doc(db, "families", S.fid), { region: r }), faltaZona(r) ? "Ahora elige tu isla." : "Festivos cambiados: " + nombreRegion(r) + ".").then(() => setTimeout(openFestivos, 300));
  }
  if (e.target.id === "famName" && e.target.value.trim()) run(updateDoc(doc(db, "families", S.fid), { name: e.target.value.trim() }), "Nombre cambiado.");
});
addEventListener("hashchange", () => { const h = location.hash.slice(1); if (TABS.some((t) => t[0] === h)) { tab = h; render(); } });
setInterval(() => { if (tab === "hoy" && !cur) render(); }, 30000);
