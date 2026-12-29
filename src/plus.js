// Nido Plus: extras de pago para toda la familia (un pago por grupo).
//   · Fotos y documentos en actividades, medicinas y notas
//   · Pasar las actividades al calendario del iPhone o de Google
//   · Extras de avisos: un segundo aviso y el resumen del día por la mañana
// Lo básico (agenda, compra, tareas, medicinas, avisos, «No puedo / Voy yo»…) es y seguirá siendo gratis.
//
// MODO (lo decide Erik; hay que cambiarlo aquí Y en firestore.rules → plusModoPrueba()):
//   'prueba'  → ahora: todo el mundo tiene Plus mientras se prueba la app. No se puede pagar.
//   'tiendas' → cuando Nido salga en Google Play y App Store: cada grupo tiene Plus gratis
//               PRUEBA_DIAS días desde que se crea (los grupos anteriores, desde LANZAMIENTO),
//               y después solo si ha pagado (campo plus.hasta del grupo, que pone el servidor, nunca el móvil).
export const PLUS = {
  modo: 'prueba',
  pruebaDias: 30,
  lanzamiento: null, // 'AAAA-MM-DD' del día que salga en las tiendas
  precioMes: '1,99 €',
  precioAno: '19,99 €',
};
const DIA = 864e5;
const ms = (x) => (x == null ? 0 : typeof x === 'number' ? x : x.toMillis ? x.toMillis() : x.__ts || 0);

/** Estado de Plus de un grupo: { activo, motivo: 'prueba'|'regalo'|'pagado'|'no', hasta } */
export function estadoPlus(fam, ahora = Date.now()) {
  if (PLUS.modo === 'prueba') return { activo: true, motivo: 'prueba', hasta: 0 };
  const pagado = ms(fam?.plus?.hasta);
  if (pagado > ahora) return { activo: true, motivo: 'pagado', hasta: pagado };
  const desde = Math.max(ms(fam?.createdAt) || 0, PLUS.lanzamiento ? Date.parse(PLUS.lanzamiento + 'T00:00:00') : 0);
  const regalo = desde + PLUS.pruebaDias * DIA;
  if (desde && regalo > ahora) return { activo: true, motivo: 'regalo', hasta: regalo };
  return { activo: false, motivo: 'no', hasta: Math.max(pagado, desde ? regalo : 0) };
}

/* ---------- Pasar al calendario (archivo .ics, el formato que entienden iPhone, Google y Outlook) ---------- */
const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const pad = (n) => String(n).padStart(2, '0');
const fechaIcs = (f, hm) => `${f.replace(/-/g, '')}T${(hm || '00:00').replace(':', '')}00`;
const esc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
/** Corta las líneas largas como pide el formato (75 bytes), sin partir letras con tilde. */
function plegar(l) {
  const out = []; let cur = '', n = 0;
  for (const ch of l) { const b = new TextEncoder().encode(ch).length; if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; } cur += ch; n += b; }
  out.push(cur); return out.join('\r\n ');
}
const VTZ = {
  'Europe/Madrid': ['BEGIN:VTIMEZONE', 'TZID:Europe/Madrid', 'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
    'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD', 'END:VTIMEZONE'],
  'Atlantic/Canary': ['BEGIN:VTIMEZONE', 'TZID:Atlantic/Canary', 'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0000', 'TZOFFSETTO:+0100', 'TZNAME:WEST', 'DTSTART:19700329T010000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
    'BEGIN:STANDARD', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0000', 'TZNAME:WET', 'DTSTART:19701025T020000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD', 'END:VTIMEZONE'],
};
const sumaMin = (hm, m) => { const t = (+hm.slice(0, 2)) * 60 + (+hm.slice(3, 5)) + m; return `${pad(Math.floor(t / 60) % 24)}:${pad(t % 60)}`; };
const dowDe = (f) => new Date(f + 'T12:00:00Z').getUTCDay();
const addDays = (f, n) => { const d = new Date(f + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** Primer día (desde «desde») en que toca una actividad semanal. */
function primerDia(e, desde) { for (let i = 0; i < 7; i++) { const f = addDays(desde, i); if ((e.days || []).includes(dowDe(f))) return f; } return null; }
const trigger = (lead) => (lead === 1440 ? '-P1D' : lead >= 60 ? `-PT${lead / 60}H` : `-PT${lead}M`);

/** Datos de una actividad para el calendario: inicio, fin, repetición y texto. null si no se puede. */
export function datosCal(e, { hoy, nombres = {}, lead = 30 }) {
  if (!e.time) return null;
  const inicio = e.date || primerDia(e, hoy);
  if (!inicio) return null;
  const fin = e.end && e.end > e.time ? e.end : sumaMin(e.time, 60);
  const kids = (e.who || []).map((x) => nombres[x]).filter(Boolean).join(', ');
  const det = [kids && `Para: ${kids}`, e.resp && nombres[e.resp] && `Lleva: ${nombres[e.resp]}`, e.pick && nombres[e.pick] && `Recoge: ${nombres[e.pick]}`, 'Apuntado en Nido · nido-familia-app.web.app'].filter(Boolean).join('\n');
  const dias = e.date ? null : (e.days || []).slice().sort().map((d) => BYDAY[d]).join(',');
  return { titulo: e.title + (kids ? ` (${kids})` : ''), inicio, hi: e.time, hf: fin, lugar: e.place || '', det, rrule: dias ? `FREQ=WEEKLY;BYDAY=${dias}` : null, skip: (e.skip || []).filter((f) => f >= hoy), lead };
}

/** Archivo .ics con varias actividades. */
export function icsDe(eventos, { tz = 'Europe/Madrid', hoy, nombres = {}, leadDe = () => 30, ahora = new Date() }) {
  const zona = VTZ[tz] ? tz : 'Europe/Madrid';
  const stamp = ahora.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nido//Agenda familiar//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Nido', `X-WR-TIMEZONE:${zona}`, ...VTZ[zona]];
  let n = 0;
  for (const e of eventos) {
    const c = datosCal(e, { hoy, nombres, lead: leadDe(e) });
    if (!c) continue;
    n++;
    L.push('BEGIN:VEVENT', `UID:${e.id}@nido-familia-app.web.app`, `DTSTAMP:${stamp}`,
      `DTSTART;TZID=${zona}:${fechaIcs(c.inicio, c.hi)}`, `DTEND;TZID=${zona}:${fechaIcs(c.inicio, c.hf)}`, `SUMMARY:${esc(c.titulo)}`);
    if (c.rrule) L.push(`RRULE:${c.rrule}`);
    if (c.rrule && c.skip.length) L.push(`EXDATE;TZID=${zona}:${c.skip.map((f) => fechaIcs(f, c.hi)).join(',')}`);
    if (c.lugar) L.push(`LOCATION:${esc(c.lugar)}`);
    L.push(`DESCRIPTION:${esc(c.det)}`);
    if (c.lead >= 0) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(c.titulo)}`, `TRIGGER:${trigger(c.lead)}`, 'END:VALARM');
    L.push('END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return { texto: L.map(plegar).join('\r\n') + '\r\n', n };
}

/** Enlace para añadir UNA actividad a Google Calendar (en Android abre la app de Calendar). */
export function enlaceGoogle(e, { tz = 'Europe/Madrid', hoy, nombres = {} }) {
  const c = datosCal(e, { hoy, nombres });
  if (!c) return null;
  const p = new URLSearchParams({ action: 'TEMPLATE', text: c.titulo, dates: `${fechaIcs(c.inicio, c.hi)}/${fechaIcs(c.inicio, c.hf)}`, ctz: tz, details: c.det });
  if (c.lugar) p.set('location', c.lugar);
  if (c.rrule) p.set('recur', 'RRULE:' + c.rrule);
  return 'https://calendar.google.com/calendar/render?' + p.toString();
}

/* ---------- Fotos: se reducen en el propio móvil antes de guardarlas ---------- */
/** Reduce una foto a JPEG: devuelve { img, mini, w, h } (en dataURL) o lanza un error claro. */
export async function prepararFoto(file, { max = 1600, limite = 650000 } = {}) {
  if (!file || !/^image\//.test(file.type || 'image/')) throw new Error('Elige una foto o una imagen.');
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('No se ha podido abrir esa imagen. Prueba con otra foto.')); i.src = url; });
    const pintar = (lado, q) => {
      const k = Math.min(1, lado / Math.max(im.naturalWidth, im.naturalHeight));
      const w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(im, 0, 0, w, h);
      return { data: c.toDataURL('image/jpeg', q), w, h };
    };
    let r = null;
    for (const [lado, q] of [[max, 0.72], [Math.round(max * 0.8), 0.62], [Math.round(max * 0.64), 0.55], [800, 0.5]]) { r = pintar(lado, q); if (r.data.length <= limite) break; }
    if (r.data.length > limite) throw new Error('La foto es demasiado grande incluso reducida.');
    return { img: r.data, mini: pintar(220, 0.6).data, w: r.w, h: r.h };
  } finally { URL.revokeObjectURL(url); }
}
