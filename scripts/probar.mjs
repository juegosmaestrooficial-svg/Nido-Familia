// Pruebas de la lógica de avisos (sin Firebase). Se ejecutan antes de cada publicación: node scripts/probar.mjs
import assert from 'node:assert';
import { buildSlots, shopSlots, alarmDoc, shift, localParts, parseTimes, replaceRefs, slotKey } from '../src/alarmas.js';

const N = { e: 'Erik', m: 'Mamá', o: 'Oihan', p: 'Papá', g: 'Germán' };

// Antelación de 30 min y cruce de medianoche
assert.deepStrictEqual(shift('18:30', 30, 1, null), { hm: '18:00', dow: 1, date: null });
assert.deepStrictEqual(shift('00:10', 30, 0, null), { hm: '23:40', dow: 6, date: null });
assert.deepStrictEqual(shift('00:10', 30, null, '2027-01-01'), { hm: '23:40', dow: null, date: '2026-12-31' });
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
console.log('Avisos: todas las pruebas pasan ✔');
