// Cálculo de los avisos de Nido. Lo usan la app (al guardar algo) y el envío automático
// (scripts/avisos.mjs). Sin dependencias: funciona igual en el navegador y en Node.
//
// Cada actividad, tarea o medicamento con aviso guarda un documento en families/{fid}/alarms
// con sus "slots" (día de la semana o fecha + hora local) y unas "keys" que el envío
// busca cada 5 minutos: `${zona}|w${díaSemana}|${HH:MM}` o `${zona}|d${AAAA-MM-DD}|${HH:MM}`.

export const LEAD = 30;                 // aviso por defecto (y el de todo lo que ya existía): 30 minutos antes
/** Antelaciones posibles, en minutos: a la hora, 10 min, 30 min, 1 h, 2 h, el día antes. */
export const OPC_AVISO = [0, 10, 30, 60, 120, 1440];
/** Los avisos con poca antelación (a la hora, 10 min) se mandan hasta 5 min antes, porque GitHub puede ir con retraso. */
export const ADELANTO = 5;
export const avisoTxt = (m) => (m === 0 ? 'a la hora' : m === 1440 ? 'el día antes' : m >= 60 ? `${m / 60} h antes` : `${m} min antes`);
export const REPEAT_MIN = 5;            // "Repetir en 5 min"
export const MAX_REPEATS = 6;
export const TZS = ['Europe/Madrid', 'Atlantic/Canary'];
export const zona = (tz) => (TZS.includes(tz) ? tz : 'Europe/Madrid');

const pad = (n) => String(n).padStart(2, '0');
export const toMin = (hm) => {
  const [h, m] = String(hm || '').split(':').map(Number);
  return Number.isFinite(h) ? h * 60 + (m || 0) : NaN;
};
export const fmt = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
export function addDays(ymd, n) {
  const [y, mo, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d + n));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}
export const parseTimes = (s) =>
  String(s || '').split(',').map((x) => x.trim()).filter((x) => /^\d{1,2}:\d{2}$/.test(x)).map((x) => fmt(toMin(x)));

/** Resta la antelación; si cae el día anterior, mueve el día o la fecha. */
export function shift(hm, lead, dow, date) {
  let m = toMin(hm) - (Number(lead) || 0);
  let dd = 0;
  while (m < 0) { m += 1440; dd--; }
  // off: días entre el aviso y la actividad (0 el mismo día, -1 si el aviso cae la víspera)
  return { hm: fmt(m), dow: dow == null ? null : (((dow + dd) % 7) + 7) % 7, date: date ? addDays(date, dd) : null, off: dd };
}

/** ¿Tiene algún aviso? alert < 0 = "No avisar" (así lo guardaban también las versiones anteriores de la app). */
export const avisa = (d) => !(Number(d.alert) < 0);
/** Antelación de un aviso concreto (campo 'aviso', o 'avisoR'/'avisoP' en actividades). -1 = sin aviso.
 *  Lo que se creó antes de esta opción no tiene el campo: sigue en 30 minutos. */
export function antes(d, campo) {
  if (!avisa(d)) return -1;
  const v = d[campo];
  if (v == null || v === '') return LEAD;
  const n = Number(v);
  return n === -1 || OPC_AVISO.includes(n) ? n : LEAD;
}
/** Segundo aviso (Nido Plus): -1 si no tiene. */
export function segundo(d) {
  if (!avisa(d) || d.aviso2 == null || d.aviso2 === '') return -1;
  const n = Number(d.aviso2);
  return OPC_AVISO.includes(n) ? n : -1;
}

/** Lista de avisos (slots) que genera un documento. */
export function buildSlots(col, d, names = {}) {
  const out = [];
  const nm = (id) => names[id] || '';
  const days = Array.isArray(d.days) ? d.days.filter((x) => x >= 0 && x <= 6) : [];
  // lead: minutos de antelación (0 = a la hora, 1440 = el día antes). El texto dice la hora, no "en X min",
  // para que siga siendo correcto aunque el aviso llegue unos minutos antes o después.
  const add = (hm, lead, notify, title, body, extra = {}) => {
    notify = [...new Set(notify.filter(Boolean))];
    if (lead < 0 || !notify.length || Number.isNaN(toMin(hm))) return;
    if (lead === 1440) title = `Mañana · ${title}`;
    const base = { kind: col, title, body, notify, lead, until: extra.until || null, ...(extra.role ? { role: extra.role } : {}) };
    if (d.date && col !== 'meds') out.push({ ...base, ...shift(hm, lead, null, d.date) });
    else days.forEach((w) => out.push({ ...base, ...shift(hm, lead, w, null) }));
  };
  if (!avisa(d)) return out;

  if (col === 'events') {
    // Quien LLEVA: antes del inicio. Quien RECOGE: antes del fin. Cada uno con su antelación. Otros: como quien lleva.
    const kids = (d.who || []).map(nm).filter(Boolean).join(', ');
    const k = kids ? ` (${kids})` : '';
    const place = d.place ? ` · ${d.place}` : '';
    const aR = antes(d, 'avisoR'), aP = antes(d, 'avisoP');
    const a2 = segundo(d); // segundo aviso (Plus): para quien lleva y quien recoge
    const llevar = (lead) => d.resp && add(d.time, lead, [d.resp], `Llevar: ${d.title || 'actividad'}${k} · ${d.time}`, `Te toca llevar${place} · empieza a las ${d.time}`, { role: 'resp' });
    const recoger = (lead) => d.pick && !Number.isNaN(toMin(d.end)) && add(d.end, lead, [d.pick], `Recoger: ${d.title || 'actividad'}${k} · ${d.end}`, `Te toca recoger${place} · termina a las ${d.end}`, { role: 'pick' });
    llevar(aR); recoger(aP);
    if (a2 >= 0) { if (aR >= 0 && a2 !== aR) llevar(a2); if (aP >= 0 && a2 !== aP) recoger(a2); }
    const others = (d.notify || []).filter((x) => x && x !== d.resp && x !== d.pick);
    add(d.time, aR >= 0 ? aR : LEAD, others, `${d.title || 'Actividad'}${k} · ${d.time}`,
      [d.resp && nm(d.resp) ? `Lleva: ${nm(d.resp)}` : '', d.pick && nm(d.pick) ? `Recoge: ${nm(d.pick)}` : '', d.place || '', `Empieza a las ${d.time}`].filter(Boolean).join(' · '));
  }
  if (col === 'meds') {
    const a = antes(d, 'aviso'), a2 = segundo(d);
    for (const lead of a2 >= 0 && a >= 0 && a2 !== a ? [a, a2] : [a]) parseTimes(d.times).forEach((t) =>
      add(t, lead, d.notify || [], `Toma: ${d.name || 'medicamento'} · ${t}`, [nm(d.person), d.dose, `a las ${t}`].filter(Boolean).join(' · '), { until: d.until || null }));
  }
  if (col === 'tasks' && d.time) {
    const a = antes(d, 'aviso'), a2 = segundo(d);
    for (const lead of a2 >= 0 && a >= 0 && a2 !== a ? [a, a2] : [a])
      add(d.time, lead, [...(d.notify || []), ...(d.who ? [d.who] : [])], `Tarea: ${d.title || ''} · ${d.time}`, d.who ? `Le toca a ${nm(d.who)} · a las ${d.time}` : `A las ${d.time}`);
  }
  return out;
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export const dowDe = (f) => { const [y, m, d] = f.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };

/** Día de la compra: aviso a todos a la hora elegida (sin antelación).
 *  plan: { days:[0-6], time:'10:00', skip:[fechas en que no toca], extra:[fechas añadidas] }
 *  opts.esFestivo(fecha) → {name} | null y opts.desde (hoy): añade el aviso de la víspera
 *  si un día de compra cae en festivo en los próximos 60 días. */
export function shopSlots(plan, opts = {}) {
  if (!plan || Number.isNaN(toMin(plan.time))) return [];
  const hm = fmt(toMin(plan.time));
  const days = (Array.isArray(plan.days) ? plan.days : []).filter((w) => w >= 0 && w <= 6);
  const skip = plan.skip || [];
  const out = days.map((w) => ({ kind: 'shop', title: 'Hoy toca hacer la compra', body: '', notify: [], until: null, dow: w, date: null, hm }));
  for (const f of plan.extra || []) if (!opts.desde || f >= opts.desde) out.push({ kind: 'shop', title: 'Hoy toca hacer la compra', body: '', notify: [], until: null, dow: null, date: f, hm });
  if (opts.esFestivo && opts.desde) {
    for (let i = 1; i <= 60; i++) {
      const f = addDays(opts.desde, i);
      if (!days.includes(dowDe(f)) || skip.includes(f)) continue;
      const fe = opts.esFestivo(f);
      if (!fe) continue;
      const [, , dd] = f.split('-').map(Number);
      out.push({ kind: 'shopwarn', title: 'Ojo: mañana es festivo', body: `Mañana (${DIAS[dowDe(f)]} ${dd}) es vuestro día de compra y es festivo (${fe.name}): puede que las tiendas cierren. Entra en Nido para cambiar el día.`, notify: [], until: null, dow: null, date: addDays(f, -1), hm });
    }
  }
  return out;
}

export const slotKey = (tz, s) => (s.date ? `${tz}|d${s.date}|${s.hm}` : `${tz}|w${s.dow}|${s.hm}`);

/** Documento que se guarda en families/{fid}/alarms/{col}_{id}. null = no hay avisos (se borra).
 *  skip: fechas en que no se hace (botón «No se hace este día», o compra cambiada de día). */
export function alarmDoc(src, tz, slots, skip = [], cambios = {}) {
  tz = zona(tz);
  if (!slots.length) return null;
  const a = { src, tz, slots, keys: [...new Set(slots.map((s) => slotKey(tz, s)))] };
  if (skip.length) a.skip = [...new Set(skip)].sort(); // fechas en que no se hace (p. ej. un festivo): no se avisa
  if (Object.keys(cambios).length) a.cambios = cambios; // cambios de un solo día: {'AAAA-MM-DD|resp': uid, o '' si falta alguien}
  return a;
}

/** Cambios de un solo día de una actividad («No puedo» / «Voy yo»), desde hoy en adelante, para el envío de avisos. */
export function cambiosDe(ev, desde) {
  const out = {};
  for (const [k, t] of Object.entries(ev.turnos || {})) {
    const [f, rol] = k.split('_');
    if (!t || (desde && f < desde) || !['resp', 'pick'].includes(rol)) continue;
    out[`${f}|${rol}`] = t.a || '';
  }
  return out;
}

/** A quién va el aviso de un slot en una fecha, teniendo en cuenta los cambios de un día. null = a nadie. */
export function destinatarios(slot, fechaAviso, cambios) {
  if (!slot.role || !cambios) return slot.notify;
  const dia = addDays(fechaAviso, -(slot.off || 0));
  const c = cambios[`${dia}|${slot.role}`];
  if (c === undefined) return slot.notify;
  return c ? [c] : null;
}

/** Fecha, hora y día de la semana en una zona horaria. */
export function localParts(date, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23',
  }).formatToParts(date).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}`, dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) };
}

/** Cambia oldId por newId en los campos de primer nivel (texto, listas y mapas como done{fecha: id}). */
export function replaceRefs(data, oldId, newId) {
  const patch = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (v === oldId) patch[k] = newId;
    else if (Array.isArray(v) && v.includes(oldId)) patch[k] = [...new Set(v.map((x) => (x === oldId ? newId : x)))];
    else if (v && typeof v === 'object' && !Array.isArray(v) && v.constructor === Object && Object.values(v).includes(oldId)) {
      patch[k] = Object.fromEntries(Object.entries(v).map(([a, b]) => [a, b === oldId ? newId : b]));
    }
  }
  return patch;
}


/* ---------- Resumen del día (Nido Plus): lo que tiene cada persona hoy ---------- */
export const HORAS_RESUMEN = ['07:00', '07:30', '08:00', '08:30', '09:00'];
const quienDia = (e, f, rol) => { const t = e.turnos?.[`${f}_${rol}`]; return t ? t.a || null : e[rol] || null; };
const ocurreDia = (e, f) => (e.date ? e.date === f : (e.days || []).includes(dowDe(f))) && !(e.skip || []).includes(f);
/** Líneas del resumen de hoy para una persona: [{ hm, txt }], ordenadas por hora. */
export function resumenDia({ events = [], tasks = [], meds = [] }, uid, fecha, nombres = {}) {
  const nm = (x) => nombres[x] || '';
  const out = [];
  for (const e of events) {
    if (!e.time || !ocurreDia(e, fecha)) continue;
    const kids = (e.who || []).filter((x) => x !== uid).map(nm).filter(Boolean).join(' y ');
    const a = kids ? ` a ${kids}` : '';
    const r = quienDia(e, fecha, 'resp') === uid, p = quienDia(e, fecha, 'pick') === uid;
    if (r && p) out.push({ hm: e.time, txt: `${e.title}: llevas y recoges tú${a}` });
    else if (r) out.push({ hm: e.time, txt: `${e.title}: llevas tú${a}` });
    else if (p) out.push({ hm: e.end || e.time, txt: `${e.title}: recoges tú${a}` });
    else if ((e.who || []).includes(uid) || (e.notify || []).includes(uid)) out.push({ hm: e.time, txt: e.title });
  }
  for (const t of tasks) {
    // Igual que en la app: las semanales, si toca hoy y no está hecha; las de una vez, mientras no estén hechas
    const toca = t.days?.length ? t.days.includes(dowDe(fecha)) && !t.done?.[fecha] : !Object.keys(t.done || {}).length && (!t.date || t.date <= fecha);
    if (toca && t.who === uid) out.push({ hm: t.time || '', txt: `Tarea: ${t.title}` });
  }
  for (const m of meds) {
    if (!(m.days || []).includes(dowDe(fecha)) || (m.until && fecha > m.until) || !(m.notify || []).includes(uid)) continue;
    for (const hm of parseTimes(m.times)) out.push({ hm, txt: `${m.name}${nm(m.person) ? ' (' + nm(m.person) + ')' : ''}` });
  }
  return out.sort((a, b) => (a.hm || '99').localeCompare(b.hm || '99'));
}
/** Texto del aviso del resumen (o null si hoy no tiene nada). */
export function textoResumen(lineas, max = 6) {
  if (!lineas.length) return null;
  const vis = lineas.slice(0, max).map((l) => (l.hm ? `${l.hm} ${l.txt}` : l.txt));
  if (lineas.length > max) vis.push(`y ${lineas.length - max} más`);
  return vis.join(' · ');
}
