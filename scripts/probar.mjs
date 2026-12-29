// Pruebas de la lógica de avisos (sin Firebase). Se ejecutan antes de cada publicación: node scripts/probar.mjs
import assert from 'node:assert';
import { buildSlots, shopSlots, alarmDoc, shift, localParts, parseTimes, replaceRefs, slotKey, dowDe, cambiosDe, destinatarios, antes, avisoTxt, addDays } from '../src/alarmas.js';
import { festivoDe, festivosDe, COMUNIDADES, ZONAS, nombreRegion, faltaZona } from '../src/festivos.js';
import { segundo, resumenDia, textoResumen } from '../src/alarmas.js';
import { PLUS, estadoPlus, icsDe, enlaceGoogle, datosCal } from '../src/plus.js';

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
assert.strictEqual(llevar.body, 'Te toca llevar · Polideportivo · empieza a las 18:30');
assert.strictEqual(llevar.lead, 30);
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

// ---- Punto 4: avisos con más opciones ----
// Lo que ya existía (sin campo nuevo) sigue en 30 min; "No avisar" se respeta
assert.strictEqual(antes({ alert: 30 }, 'avisoR'), 30);
assert.strictEqual(antes({ alert: 15 }, 'aviso'), 30);
assert.strictEqual(antes({ alert: -1, avisoR: 10 }, 'avisoR'), -1);
assert.strictEqual(antes({ alert: 30, avisoR: 0 }, 'avisoR'), 0);
assert.strictEqual(antes({ alert: 30, avisoR: 45 }, 'avisoR'), 30); // valor raro → 30
assert.strictEqual(antes({ alert: 30, avisoP: -1 }, 'avisoP'), -1);
assert.deepStrictEqual([0, 10, 30, 60, 120, 1440].map(avisoTxt), ['a la hora', '10 min antes', '30 min antes', '1 h antes', '2 h antes', 'el día antes']);
// Lleva: 10 min antes; recoge: a la hora
const dist = buildSlots('events', { title: 'Piscina', time: '17:00', end: '18:00', days: [2], alert: 30, avisoR: 10, avisoP: 0, resp: 'e', pick: 'm' }, N);
assert.strictEqual(dist.find((x) => x.role === 'resp').hm, '16:50');
assert.strictEqual(dist.find((x) => x.role === 'pick').hm, '18:00');
assert.strictEqual(dist.find((x) => x.role === 'pick').lead, 0);
// Solo a quien recoge (quien lleva: "No avisar")
const solo = buildSlots('events', { title: 'Piscina', time: '17:00', end: '18:00', days: [2], alert: 30, avisoR: -1, avisoP: 60, resp: 'e', pick: 'm' }, N);
assert.strictEqual(solo.length, 1); assert.strictEqual(solo[0].role, 'pick'); assert.strictEqual(solo[0].hm, '17:00');
// El día antes: cita el jueves 14 de enero a las 17:00 → aviso el miércoles 13 a las 17:00
const dia = buildSlots('events', { title: 'Dentista', time: '17:00', date: '2027-01-14', alert: 30, avisoR: 1440, resp: 'p' }, N)[0];
assert.strictEqual(dia.date, '2027-01-13'); assert.strictEqual(dia.hm, '17:00'); assert.strictEqual(dia.off, -1);
assert.ok(dia.title.startsWith('Mañana · Llevar: Dentista'));
// Semanal el día antes: martes 17:00 → aviso lunes 17:00; un cambio de ese martes se aplica al aviso del lunes
const sem = buildSlots('events', { title: 'Piscina', time: '17:00', days: [2], alert: 30, avisoR: 1440, resp: 'e' }, N)[0];
assert.strictEqual(sem.dow, 1);
assert.deepStrictEqual(destinatarios(sem, '2027-01-11', { '2027-01-12|resp': 'p' }), ['p']);
// 1 h y 2 h antes, y medicamentos y tareas
assert.strictEqual(buildSlots('meds', { name: 'J', times: '09:00', days: [1], alert: 30, aviso: 60, notify: ['p'] }, N)[0].hm, '08:00');
assert.strictEqual(buildSlots('tasks', { title: 'T', who: 'g', days: [1], time: '21:00', alert: 30, aviso: 120 }, N)[0].hm, '19:00');
assert.strictEqual(buildSlots('tasks', { title: 'T', who: 'g', days: [1], time: '21:00', alert: -1, aviso: 120 }, N).length, 0);
// "Avisar también a" sigue a quien lleva; si quien lleva no quiere aviso, les llega 30 min antes
const otros = buildSlots('events', { title: 'Inglés', time: '17:30', days: [5], alert: 30, avisoR: -1, notify: ['g'], resp: 'p' }, N);
assert.strictEqual(otros.length, 1); assert.strictEqual(otros[0].hm, '17:00');

// ---- Punto 6: festivos de toda España en 2027 (BOE-A-2026-21254) ----
const DOW = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
// Días de la semana que da el BOE para cada fecha (comprobados uno a uno)
const ESPERA_DIA = { '2027-01-01': 'vie', '2027-01-06': 'mié', '2027-02-02': 'mar', '2027-03-01': 'lun', '2027-03-10': 'mié', '2027-03-19': 'vie',
  '2027-03-25': 'jue', '2027-03-26': 'vie', '2027-03-29': 'lun', '2027-04-23': 'vie', '2027-05-01': 'sáb', '2027-05-17': 'lun', '2027-05-27': 'jue',
  '2027-05-31': 'lun', '2027-06-09': 'mié', '2027-06-17': 'jue', '2027-06-24': 'jue', '2027-07-28': 'mié', '2027-08-05': 'jue', '2027-08-16': 'lun',
  '2027-09-08': 'mié', '2027-09-11': 'sáb', '2027-09-15': 'mié', '2027-09-17': 'vie', '2027-09-24': 'vie', '2027-10-04': 'lun', '2027-10-07': 'jue',
  '2027-10-09': 'sáb', '2027-10-11': 'lun', '2027-10-12': 'mar', '2027-11-01': 'lun', '2027-12-06': 'lun', '2027-12-08': 'mié', '2027-12-25': 'sáb' };
const regiones = [...Object.keys(COMUNIDADES).flatMap((c) => (ZONAS[c] ? Object.keys(ZONAS[c]).map((z) => (z ? `${c}-${z}` : c)) : [c]))];
for (const r of regiones) {
  const f27 = Object.keys(festivosDe(r)).filter((f) => f.startsWith('2027'));
  // Cada comunidad tiene 12 fiestas laborales (más las 2 locales que añade cada familia)
  assert.strictEqual(f27.length, 12, `${r}: ${f27.length} festivos`);
  for (const f of f27) assert.strictEqual(DOW[dowDe(f)], ESPERA_DIA[f], `${r} ${f}`);
}
assert.strictEqual(Object.keys(festivosDe('ES-CN')).length, 11); // Canarias sin isla: falta la fiesta insular
assert.ok(faltaZona('ES-CN') && !faltaZona('ES-CN-TF') && !faltaZona('ES-CT'));
// Comunes a toda España
for (const r of regiones) for (const f of ['2027-01-01', '2027-01-06', '2027-03-26', '2027-05-01', '2027-10-12', '2027-11-01', '2027-12-06', '2027-12-08', '2027-12-25']) assert.ok(festivosDe(r)[f], `${r} ${f}`);
// Fechas propias que cambian entre comunidades
const tiene = (r, f) => !!festivosDe(r)[f];
const con = (f) => regiones.filter((r) => tiene(r, f)).map((r) => r.slice(0, 5)).filter((x, i, a) => a.indexOf(x) === i).sort();
assert.deepStrictEqual(con('2027-03-19'), ['ES-GA', 'ES-MC', 'ES-MD', 'ES-NC', 'ES-VC']);                         // San José
assert.deepStrictEqual(con('2027-03-29'), ['ES-CT', 'ES-IB', 'ES-NC', 'ES-PV', 'ES-RI', 'ES-VC']);                 // Lunes de Pascua
assert.deepStrictEqual(con('2027-08-16'), ['ES-AN', 'ES-AR', 'ES-AS', 'ES-CL', 'ES-CN', 'ES-MD']);                 // lunes tras la Asunción
assert.deepStrictEqual(con('2027-03-25').length, 17);                                                             // Jueves Santo: todas menos Cataluña y C. Valenciana
assert.ok(!tiene('ES-CT', '2027-03-25') && !tiene('ES-VC', '2027-03-25'));
// Arán: el Lunes de Pascua pasa al 17 de junio
assert.ok(tiene('ES-CT', '2027-03-29') && !tiene('ES-CT-ARAN', '2027-03-29') && tiene('ES-CT-ARAN', '2027-06-17') && !tiene('ES-CT', '2027-06-17'));
// Canarias: una fiesta por isla
assert.deepStrictEqual(['TF', 'GC', 'LP', 'LZ', 'FV', 'EH', 'GO'].map((z) => Object.keys(festivosDe('ES-CN-' + z)).find((f) => !festivosDe('ES-CN')[f])),
  ['2027-02-02', '2027-09-08', '2027-08-05', '2027-09-15', '2027-09-17', '2027-09-24', '2027-10-04']);
// Cantabria 2027 queda igual que antes (y se mantiene 2026)
assert.deepStrictEqual(Object.keys(festivosDe('ES-CB')).filter((f) => f.startsWith('2027')).sort(),
  ['2027-01-01', '2027-01-06', '2027-03-25', '2027-03-26', '2027-05-01', '2027-07-28', '2027-09-15', '2027-10-12', '2027-11-01', '2027-12-06', '2027-12-08', '2027-12-25']);
assert.strictEqual(festivoDe('2026-12-25', 'ES-CB').name, 'Navidad');
assert.strictEqual(festivoDe('2027-03-25', 'ES-CT'), null);
assert.strictEqual(nombreRegion('ES-CN-TF'), 'Canarias · Tenerife');
assert.strictEqual(nombreRegion('ES-CT-ARAN'), "Cataluña · Val d'Aran");
// Los festivos locales de la familia siguen funcionando con cualquier comunidad
assert.strictEqual(festivoDe('2027-05-15', 'ES-MD', [{ date: '2027-05-15', name: 'San Isidro', tipo: 'festivo' }]).name, 'San Isidro');

// ---- Nido Plus: segundo aviso ----
assert.strictEqual(segundo({ alert: 30 }), -1);                 // lo de antes no tiene segundo aviso
assert.strictEqual(segundo({ alert: 30, aviso2: 1440 }), 1440);
assert.strictEqual(segundo({ alert: -1, aviso2: 1440 }), -1);   // «No avisar» manda
const dos = buildSlots('events', { title: 'Dentista', date: '2027-01-14', time: '17:00', end: '18:00', alert: 30, avisoR: 10, avisoP: 0, aviso2: 1440, resp: 'p', pick: 'm' }, N);
assert.deepStrictEqual(dos.map((x) => `${x.role}|${x.date}|${x.hm}|${x.lead}`).sort(),
  ['pick|2027-01-13|18:00|1440', 'pick|2027-01-14|18:00|0', 'resp|2027-01-13|17:00|1440', 'resp|2027-01-14|16:50|10']);
// Segundo aviso igual al primero: no se duplica
assert.strictEqual(buildSlots('events', { title: 'X', date: '2027-01-14', time: '17:00', alert: 30, avisoR: 30, aviso2: 30, resp: 'p' }, N).length, 1);
// Quien no quiere aviso tampoco recibe el segundo
assert.strictEqual(buildSlots('events', { title: 'X', date: '2027-01-14', time: '17:00', end: '18:00', alert: 30, avisoR: 30, avisoP: -1, aviso2: 60, resp: 'p', pick: 'm' }, N).filter((x) => x.role === 'pick').length, 0);
assert.deepStrictEqual(buildSlots('meds', { name: 'J', times: '09:00', days: [1], alert: 30, aviso: 0, aviso2: 30, notify: ['p'] }, N).map((x) => x.hm).sort(), ['08:30', '09:00']);
assert.deepStrictEqual(buildSlots('tasks', { title: 'T', who: 'g', days: [1], time: '21:00', alert: 30, aviso: 10, aviso2: 120 }, N).map((x) => x.hm).sort(), ['19:00', '20:50']);

// ---- Nido Plus: resumen del día ----
const datos = {
  events: [
    { id: 'a', title: 'Colegio', days: [1, 2, 3, 4, 5], time: '09:00', end: '14:00', who: ['h', 's'], resp: 'p', pick: 'p', turnos: { '2027-01-13_pick': { de: 'p', a: 'm' } } },
    { id: 'b', title: 'Fútbol', days: [3], time: '18:00', end: '19:30', who: ['h'], resp: 'm', pick: 'p' },
    { id: 'c', title: 'Inglés', days: [3], time: '16:00', who: ['s'], resp: 'm', skip: ['2027-01-13'] },
  ],
  tasks: [{ title: 'Sacar la basura', who: 'p', days: [3], time: '21:00', done: {} }, { title: 'Hecha', who: 'p', days: [3], done: { '2027-01-13': 'p' } }, { title: 'Llamar al pediatra', who: 'p', days: [], done: {} }],
  meds: [{ name: 'Dalsy', person: 's', times: '09:00, 21:00', days: [3], notify: ['p'], until: '2027-01-20' }],
};
const nombresR = { p: 'Papá', m: 'Mamá', h: 'Hugo', s: 'Sara' };
const rp = resumenDia(datos, 'p', '2027-01-13', nombresR); // miércoles 13: ese día recoge Mamá el cole
assert.deepStrictEqual(rp.map((x) => `${x.hm} ${x.txt}`), ['09:00 Colegio: llevas tú a Hugo y Sara', '09:00 Dalsy (Sara)', '19:30 Fútbol: recoges tú a Hugo', '21:00 Tarea: Sacar la basura', '21:00 Dalsy (Sara)', ' Tarea: Llamar al pediatra']);
const rm = resumenDia(datos, 'm', '2027-01-13', nombresR);
assert.deepStrictEqual(rm.map((x) => x.txt), ['Colegio: recoges tú a Hugo y Sara', 'Fútbol: llevas tú a Hugo']); // Inglés no se hace ese día
assert.strictEqual(textoResumen([]), null);
assert.ok(textoResumen(rp, 3).endsWith('y 3 más'));

// ---- Nido Plus: quién lo tiene ----
assert.strictEqual(PLUS.modo, 'prueba');
assert.deepStrictEqual(estadoPlus({}), { activo: true, motivo: 'prueba', hasta: 0 }); // ahora, todos
PLUS.modo = 'tiendas';
const DIA_MS = 864e5, t0 = Date.parse('2027-03-01T10:00:00Z');
assert.strictEqual(estadoPlus({ createdAt: { __ts: t0 } }, t0 + 29 * DIA_MS).motivo, 'regalo');   // 30 días gratis
assert.strictEqual(estadoPlus({ createdAt: { __ts: t0 } }, t0 + 31 * DIA_MS).activo, false);      // luego, gratis sin Plus
assert.strictEqual(estadoPlus({ createdAt: { __ts: t0 }, plus: { hasta: { __ts: t0 + 400 * DIA_MS } } }, t0 + 31 * DIA_MS).motivo, 'pagado');
PLUS.lanzamiento = '2027-03-01';                                                              // grupos de antes del lanzamiento
assert.strictEqual(estadoPlus({ createdAt: { __ts: Date.parse('2026-12-01') } }, t0 + 10 * DIA_MS).motivo, 'regalo');
PLUS.modo = 'prueba'; PLUS.lanzamiento = null;

// ---- Nido Plus: pasar al calendario ----
const evCal = [
  { id: 'cole', title: 'Colegio', days: [1, 3, 5], time: '09:00', end: '14:00', who: ['h'], resp: 'p', pick: 'm', place: 'CEIP Pérez Galdós; patio', avisoR: 10, alert: 30, skip: ['2027-01-13', '2026-01-01'] },
  { id: 'dent', title: 'Dentista', date: '2027-01-14', time: '17:00', who: ['h'], alert: 30, avisoR: 1440 },
  { id: 'sin', title: 'Sin hora', days: [1] },
];
const cal = icsDe(evCal, { tz: 'Europe/Madrid', hoy: '2027-01-11', nombres: nombresR, leadDe: (e) => e.avisoR ?? 30, ahora: new Date('2027-01-11T08:00:00Z') });
assert.strictEqual(cal.n, 2);
const L = cal.texto.replace(/\r\n /g, '').split('\r\n');
assert.ok(cal.texto.includes('\r\n') && L[0] === 'BEGIN:VCALENDAR' && L.includes('END:VCALENDAR') && L.includes('TZID:Europe/Madrid'));
assert.ok(L.includes('DTSTART;TZID=Europe/Madrid:20270111T090000') && L.includes('DTEND;TZID=Europe/Madrid:20270111T140000'));
assert.ok(L.includes('RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR'));
assert.ok(L.includes('EXDATE;TZID=Europe/Madrid:20270113T090000'));             // «no se hace» ese día (el pasado, no)
assert.ok(L.includes('LOCATION:CEIP Pérez Galdós\\; patio'));                   // ; escapado
assert.ok(L.includes('TRIGGER:-PT10M') && L.includes('TRIGGER:-P1D'));
assert.ok(L.includes('DTSTART;TZID=Europe/Madrid:20270114T170000') && L.includes('DTEND;TZID=Europe/Madrid:20270114T180000')); // sin fin: 1 hora
assert.ok(L.includes('UID:cole@nido-familia-app.web.app') && L.filter((l) => l === 'BEGIN:VEVENT').length === 2);
assert.ok(cal.texto.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75));    // líneas cortadas como pide el formato
assert.ok(datosCal(evCal[0], { hoy: '2027-01-11', nombres: nombresR }).det.includes('Lleva: Papá'));
const g = new URL(enlaceGoogle(evCal[0], { tz: 'Europe/Madrid', hoy: '2027-01-12', nombres: nombresR }));
assert.strictEqual(g.searchParams.get('dates'), '20270113T090000/20270113T140000');   // desde el martes, la siguiente es el miércoles
assert.strictEqual(g.searchParams.get('recur'), 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR');
assert.strictEqual(g.searchParams.get('ctz'), 'Europe/Madrid');
console.log('Avisos, festivos y Nido Plus: todas las pruebas pasan ✔');
