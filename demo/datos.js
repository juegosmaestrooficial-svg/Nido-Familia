// Datos de ejemplo de la DEMO: una familia con Papá, Mamá, Hugo y Sara (y la abuela, sin móvil).
// Las fechas se calculan a partir de hoy, para que siempre haya cosas en Hoy y en la Agenda.
export const PERSONAS = [{ id: 'papa', name: 'Papá' }, { id: 'mama', name: 'Mamá' }, { id: 'hugo', name: 'Hugo' }, { id: 'sara', name: 'Sara' }];
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function sembrar() {
  const F = 'familia-demo', ahora = Date.now(), hoyD = new Date(), hoy = ymd(hoyD), dw = hoyD.getDay();
  const dia = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
  const dow = (n) => (dw + n) % 7;
  const ts = (minAtras) => ({ __ts: ahora - minAtras * 60000 });
  const out = {}, f = (p, d) => (out[`families/${F}/${p}`] = d);
  out[`families/${F}`] = { name: 'Familia Demo', code: 'DEMO26', createdBy: 'papa', createdAt: ts(60 * 24 * 30), tz: 'Europe/Madrid', region: 'ES-CB' };
  out['invites/DEMO26'] = { familyId: F, createdBy: 'papa', famName: 'Familia Demo' };
  const m = [['papa', 'Papá', 'Padre', '#2a8bd6', true, true], ['mama', 'Mamá', 'Madre', '#ef5a3a', true, true], ['hugo', 'Hugo', 'Hijo · 13 años', '#1f9d8b', false, false], ['sara', 'Sara', 'Hija · 9 años', '#7b5cd6', false, false]];
  m.forEach(([id, name, role, color, admin, adulto], i) => {
    f(`members/${id}`, { name, role, color, admin, adulto, virtual: false, joinedAt: ts(60 * 24 * 30 - i) });
    out[`users/${id}`] = { families: [F], current: F };
  });
  f('members/abuela', { name: 'Abuela Carmen', role: 'Abuela', color: '#e0a100', admin: false, virtual: true, code: 'ABUE26', codeExp: { __ts: ahora + 5 * 864e5 }, joinedAt: ts(60 * 24 * 29) });
  out['invites/ABUE26'] = { familyId: F, memberId: 'abuela', createdBy: 'papa', name: 'Abuela Carmen', color: '#e0a100', role: 'Abuela', expira: { __ts: ahora + 5 * 864e5 } };

  const ev = (id, d) => f(`events/${id}`, { cat: 'extra', who: [], notify: [], alert: 30, by: 'mama', at: ts(60 * 24 * 7), ...d });
  // Hoy: natación de Sara. Papá ha dicho que hoy no puede recogerla → «Falta quien recoja a Sara»
  ev('natacion', { title: 'Natación', days: [dw], time: '17:30', end: '18:30', who: ['sara'], resp: 'mama', pick: 'papa', place: 'Piscina municipal', avisoR: 30, avisoP: 10,
    turnos: { [`${hoy}_pick`]: { de: 'papa', a: null, por: 'papa', at: ahora - 40 * 60000 } } });
  ev('ingles', { title: 'Inglés', days: [dw, dow(2)], time: '16:00', end: '17:00', who: ['sara'], resp: 'mama', pick: 'mama', place: 'Academia', avisoR: 30, avisoP: 30 });
  ev('futbol', { title: 'Fútbol', days: [dow(1), dow(3)], time: '18:00', end: '19:30', who: ['hugo'], resp: 'papa', pick: 'mama', place: 'Campo municipal', avisoR: 30, avisoP: 30, notify: ['hugo'] });
  ev('cole', { title: 'Recoger del cole', cat: 'recogida', days: [1, 2, 3, 4, 5], time: '14:00', who: ['hugo', 'sara'], resp: 'papa', avisoR: 10 });
  ev('excursion', { title: 'Excursión al museo', cat: 'cole', date: dia(2), time: '08:30', end: '15:00', who: ['sara'], resp: 'mama', pick: 'papa', avisoR: 1440, avisoP: 30 });
  ev('dentista', { title: 'Dentista', cat: 'medico', date: dia(10), time: '17:00', end: '17:45', who: ['hugo'], resp: 'papa', pick: 'papa', place: 'Clínica dental', avisoR: 1440, avisoP: -1 });
  ev('cumple', { title: 'Cumpleaños de la abuela', cat: 'cumple', date: dia(5), time: '20:00', who: ['papa', 'mama', 'hugo', 'sara'], avisoR: 1440 });

  const tk = (id, d) => f(`tasks/${id}`, { days: [], done: {}, alert: 30, by: 'mama', at: ts(60 * 24 * 7), ...d });
  tk('basura', { title: 'Sacar la basura', who: 'hugo', days: [0, 1, 2, 3, 4, 5, 6], time: '21:00', aviso: 30 });
  tk('mesa', { title: 'Poner la mesa', who: 'sara', days: [0, 1, 2, 3, 4, 5, 6], time: '20:30', aviso: 10 });
  tk('cama', { title: 'Hacer la cama', who: 'hugo', days: [0, 1, 2, 3, 4, 5, 6], done: { [hoy]: 'hugo' } });
  tk('juguetes', { title: 'Recoger los juguetes', who: 'sara', days: [0, 1, 2, 3, 4, 5, 6], done: { [dia(-1)]: 'sara', [dia(-2)]: 'sara' } });
  tk('regalo', { title: 'Comprar el regalo de la abuela', who: 'papa', date: dia(3), by: 'mama' });

  const sh = (id, name, cat, d = {}) => f(`shop/${id}`, { name, qty: '', cat, by: 'mama', done: false, at: ts(100), ...d });
  sh('leche', 'Leche', 'Supermercado', { qty: '6 bricks' }); sh('yogures', 'Yogures', 'Supermercado', { done: true, doneBy: 'papa' });
  sh('pan', 'Pan', 'Panadería', { by: 'papa' }); sh('platanos', 'Plátanos', 'Frutería'); sh('manzanas', 'Manzanas', 'Frutería', { by: 'sara' });
  sh('pollo', 'Pechugas de pollo', 'Carnicería'); sh('dalsy', 'Dalsy (ibuprofeno infantil)', 'Farmacia', { by: 'papa' });
  f('settings/shop', { days: [6], time: '10:00' });

  f('meds/dalsy', { name: 'Dalsy', dose: '5 ml', person: 'sara', times: '09:00, 15:00, 21:00', days: [0, 1, 2, 3, 4, 5, 6], until: dia(3), notify: ['mama', 'papa'], alert: 30, aviso: 10, by: 'mama', at: ts(60 * 24) });
  f('meds/vitd', { name: 'Vitamina D', dose: '1 gota', person: 'hugo', times: '08:00', days: [0, 1, 2, 3, 4, 5, 6], notify: ['mama'], alert: 30, aviso: 0, by: 'mama', at: ts(60 * 24 * 20) });
  // Tomas ya dadas hoy (solo las que ya han pasado a esta hora)
  const min = hoyD.getHours() * 60 + hoyD.getMinutes();
  if (min > 9 * 60 + 5) f(`log/dalsy_${hoy}_0900`, { med: 'dalsy', date: hoy, time: '09:00', by: 'mama', dio: 'mama', hora: '09:05', at: ts(min - 545) });
  if (min > 8 * 60 + 10) f(`log/vitd_${hoy}_0800`, { med: 'vitd', date: hoy, time: '08:00', by: 'papa', dio: 'papa', hora: '08:10', at: ts(min - 490) });

  f('notes/n1', { text: 'Pasado mañana excursión de Sara: llevar almuerzo y gorra.', pinned: true, by: 'mama', at: ts(300) });
  f('notes/n2', { text: 'Reunión del cole el jueves a las 17:00.', pinned: false, by: 'papa', at: ts(200) });
  f('notes/n3', { text: 'Me hacen falta botas de fútbol nuevas (talla 39).', pinned: false, by: 'hugo', at: ts(90) });
  f('contacts/c1', { name: 'Pediatra (centro de salud)', tag: 'Pediatra', phone: '942 000 000', by: 'mama', at: ts(9999) });
  f('contacts/c2', { name: 'Colegio', tag: 'Secretaría', phone: '942 000 001', by: 'papa', at: ts(9999) });
  f('contacts/c3', { name: 'Entrenador de Hugo', tag: 'Fútbol', phone: '600 000 000', by: 'papa', at: ts(9999) });

  f('notices/m1', { text: 'Papá no puede recoger a Sara (Natación, hoy a las 18:30). ¿Alguien puede? Entra en Nido y pulsa «Voy yo».', to: ['mama'], by: 'papa', at: ts(40), enviado: true });
  f('notices/m2', { text: 'Llego en 10 minutos', to: ['mama', 'hugo', 'sara'], by: 'papa', at: ts(15), enviado: true });
  f('solicitudes/tia-ana', { name: 'Tía Ana', color: '#d6366e', joinCode: 'DEMO26', at: ts(25), avisado: true });
  return out;
}
