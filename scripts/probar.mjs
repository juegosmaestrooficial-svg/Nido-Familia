// Pruebas de la lógica de avisos (sin Firebase). Se ejecutan antes de cada publicación: node scripts/probar.mjs
import assert from 'node:assert';
import { buildSlots, shopSlots, alarmDoc, shift, localParts, parseTimes, replaceRefs, slotKey, dowDe, cambiosDe, destinatarios } from '../src/alarmas.js';
import { festivoDe } from '../src/festivos.js';

const N = { e: 'Erik', m: 'Mamá', o: 'Oihan', p: 'Papá', g: 'Germán' };

// Antelación de 30 min y cruce de medianoche
assert.deepStrictEqual(shift('18:30', 30, 1, null), { hm: '18:00', dow: 1, date: null, off: 0 });
assert.deepStrictEqual(shift('00:10', 30, 0, null), { hm: '23:40', dow: 6, date: null, off: -1 });
assert.deepStrictEqual(shift('00:10', 30, null, '2027-01-01'), { hm: '23:40', dow: null, date: '2026-12-31', off: -1 });
assert.deepStrictEqual(parseTimes('8:00, 20:30, mal'), ['08:00', '20:30']);

// Fútbol de Oihan L y X de 18:30 a 20:00: lleva Erik, recoge Mamá
const fut = buildSlots('events', { title: 'Fútbol', time: '18:30', end: '20:00', days: [1, 3], alert: 30, who: ['o'], resp: 'e', pick: 'm', place: 'Polideportivo', notify: [] }, N);
assert.strictEqual(fut.length, 4);
const llevar = fut.find((s) => s.title.startsWith('Llevar'));
const recoger = fut.find((s) => s.title.startsWith('Recoger'));
assert.deepStrictEqual(llevar.notify, ['e']); assert.strictEqual(llevar.hm, '18:00');
assert.strictEqual(llevar.title, 'Llevar: Fútbol (Oihan) · 18:30');
assert.strictEqual(llevar.body, 'Te toca llevar · Polideportivo · empieza en 30 min');
assert.deepStrictEqual(recoger.notify, ['m']); assert.strictEqual(recoger.hm, '19:30');
// Los valores antiguos (15, 0…) cuentan como "30 min antes"; -1 es "No avisar"
assert.strictEqual(buildSlots('events', { title: 'X', time: '10:00', days: [1], alert: 15, resp: 'p' }, N)[0].hm, '09:30');
assert.strictEqual(buildSlots('events', { title: 'X', time: '10:00', days: [1], alert: -1, resp: 'p' }, N).length, 0);
// "Avisar también a" no repite a quien lleva
const ev = buildSlots('events', { title: 'Inglés', time: '17:30', days: [5], alert: 30, notify: ['p', 'g'], resp: 'p' }, N);
assert.strictEqual(ev.length, 2); assert.deepStrictEqual(ev[1].notify, ['g']);
// Cita con fecha
const cita = buildSlots('events', { title: 'Dentista', time: '10:00', date: '2026-12-15', alert: 30, resp: 'p' }, N);
assert.strictEqual(cita.length, 1); assert.strictEqual(cita[0].date, '2026-12-15'); assert.strictEqual(cita[0].hm, '09:30');
// Medicamento 2 tomas x 7 días con fecha de fin
const med = buildSlots('meds', { name: 'Jarabe', dose: '5 ml', person: 'g', times: '09:00, 21:00', days: [0, 1, 2, 3, 4, 5, 6], alert: 30, notify: ['p'], until: '2026-12-20' }, N);
assert.strictEqual(med.length, 14); assert.strictEqual(med[0].until, '2026-12-20'); assert.strictEqual(med[0].hm, '08:30');
// Tarea con hora avisa al responsable
const t = buildSlots('tasks', { title: 'Sacar la basura', who: 'g', days: [1], time: '21:00', alert: 30 }, N);
assert.strictEqual(t.length, 1); assert.deepStrictEqual(t[0].notify, ['g']);
// Día de la compra
const sh = shopSlots({ days: [6], time: '10:00' });
assert.strictEqual(sh.length, 1); assert.strictEqual(sh[0].hm, '10:00');
// Documento de alarmas y sus claves
const doc = alarmDoc('events/abc', 'Europe/Madrid', fut);
assert.deepStrictEqual(doc.keys.sort(), ['Europe/Madrid|w1|18:00', 'Europe/Madrid|w1|19:30', 'Europe/Madrid|w3|18:00', 'Europe/Madrid|w3|19:30']);
assert.strictEqual(alarmDoc('x', 'America/Lima', fut).tz, 'Europe/Madrid');
assert.strictEqual(alarmDoc('x', 'Europe/Madrid', []), null);
assert.strictEqual(slotKey('Europe/Madrid', cita[0]), 'Europe/Madrid|d2026-12-15|09:30');
// Hora local en Madrid y Canarias
const d = new Date('2026-12-10T16:05:00Z');
assert.deepStrictEqual(localParts(d, 'Europe/Madrid'), { date: '2026-12-10', hm: '17:05', dow: 4 });
assert.deepStrictEqual(localParts(d, 'Atlantic/Canary'), { date: '2026-12-10', hm: '16:05', dow: 4 });
// Ocupar el hueco de una persona creada: cambia sus referencias
assert.deepStrictEqual(
  replaceRefs({ title: 'Fútbol', who: ['V', 'p'], notify: ['V'], resp: 'V', done: { '2026-12-10': 'V' }, by: 'p' }, 'V', 'U'),
  { who: ['U', 'p'], notify: ['U'], resp: 'U', done: { '2026-12-10': 'U' } });
// Festivos de Cantabria y propios
assert.strictEqual(festivoDe('2026-12-08', 'ES-CB').name, 'Inmaculada Concepción');
assert.strictEqual(festivoDe('2026-12-09', 'ES-CB'), null);
assert.strictEqual(festivoDe('2026-12-08', ''), null);
const propios = [{ date: '2026-12-14', name: 'Fiesta local', tipo: 'festivo' }, { date: '2026-12-22', hasta: '2027-01-07', name: 'Vacaciones de Navidad', tipo: 'nocole' }];
assert.strictEqual(festivoDe('2026-12-14', 'ES-CB', propios).name, 'Fiesta local');
assert.strictEqual(festivoDe('2026-12-30', 'ES-CB', propios).tipo, 'nocole');
assert.strictEqual(festivoDe('2026-12-25', 'ES-CB', propios).tipo, 'festivo'); // Navidad pesa más que "sin cole"
assert.strictEqual(dowDe('2026-12-10'), 4);
// Compra los jueves: el jueves 24 no es festivo, el viernes 25 sí. Compra los viernes → aviso la víspera (jueves 24)
const esF = (f) => festivoDe(f, 'ES-CB');
const pv = shopSlots({ days: [5], time: '10:00' }, { esFestivo: esF, desde: '2026-12-10' });
const warn = pv.filter((x) => x.kind === 'shopwarn');
assert.strictEqual(warn[0].date, '2026-12-24');
assert.ok(warn[0].body.includes('viernes 25') && warn[0].body.includes('Navidad'));
// Si se cambia ese día (skip), ya no hay aviso de víspera para ese viernes, y el día nuevo entra como fecha
const pv2 = shopSlots({ days: [5], time: '10:00', skip: ['2026-12-25'], extra: ['2026-12-23'] }, { esFestivo: esF, desde: '2026-12-10' });
assert.ok(!pv2.some((x) => x.kind === 'shopwarn' && x.date === '2026-12-24'));
assert.ok(pv2.some((x) => x.kind === 'shop' && x.date === '2026-12-23'));
assert.deepStrictEqual(alarmDoc('settings/shop', 'Europe/Madrid', pv2, ['2026-12-25']).skip, ['2026-12-25']);
// «No puedo» / «Voy yo»: solo ese día cambia a quién va el aviso
const ev2 = { title: 'Fútbol', time: '18:30', end: '20:00', days: [3], alert: 30, who: ['o'], resp: 'e', pick: 'm',
  turnos: { '2026-12-30_pick': { de: 'm', a: 'p', por: 'p' }, '2026-12-30_resp': { de: 'e', a: null, por: 'e' }, '2026-12-01_pick': { de: 'm', a: 'g' } } };
const cb = cambiosDe(ev2, '2026-12-27');
assert.deepStrictEqual(cb, { '2026-12-30|pick': 'p', '2026-12-30|resp': '' });
const sl = buildSlots('events', ev2, N);
const rec = sl.find((x) => x.role === 'pick'), lle = sl.find((x) => x.role === 'resp');
assert.deepStrictEqual(destinatarios(rec, '2026-12-30', cb), ['p']);     // el miércoles 30 recoge Papá
assert.deepStrictEqual(destinatarios(rec, '2027-01-06', cb), ['m']);     // la semana siguiente vuelve a Mamá
assert.strictEqual(destinatarios(lle, '2026-12-30', cb), null);          // nadie lleva aún: no se avisa a Erik
assert.deepStrictEqual(destinatarios({ notify: ['x'] }, '2026-12-30', cb), ['x']); // avisos antiguos sin rol: igual
// Aviso que cae la víspera (actividad a las 00:15): el cambio se busca en el día de la actividad
const noche = buildSlots('events', { title: 'Tren', time: '00:15', days: [4], alert: 30, resp: 'e' }, N)[0];
assert.strictEqual(noche.off, -1);
assert.deepStrictEqual(destinatarios(noche, '2026-12-30', { '2026-12-31|resp': 'p' }), ['p']);
console.log('Avisos: todas las pruebas pasan ✔');
