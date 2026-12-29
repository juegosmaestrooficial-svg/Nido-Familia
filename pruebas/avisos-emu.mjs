// Prueba del envío de avisos (scripts/avisos.mjs) contra el simulador de Firebase, en modo --prueba
// (dice a quién mandaría cada aviso, sin mandarlo). Se lanza en GitHub, nunca contra el proyecto real.
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { localParts, addDays } from '../src/alarmas.js';

process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
const db = getFirestore(initializeApp({ projectId: 'demo-nido' }, 'avisos'));
const TZ = 'Europe/Madrid', F = 'famAvisos';
const en = (min) => localParts(new Date(Date.now() + min * 60000), TZ); // {date, hm, dow} dentro de min minutos
const hoy = en(0).date;
const b = db.batch();
b.set(db.doc(`families/${F}`), { name: 'Familia Avisos', tz: TZ });
for (const [id, name, admin] of [['ana', 'Ana', true], ['bea', 'Bea', false], ['car', 'Carlos', false]]) b.set(db.doc(`families/${F}/members/${id}`), { name, admin, virtual: false });
const alarma = (id, slot, extra = {}) => b.set(db.doc(`families/${F}/alarms/${id}`), { src: id, tz: TZ, slots: [slot], keys: [`${TZ}|d${slot.date}|${slot.hm}`], ...extra });
const hace2 = en(-2), dentro3 = en(3), hace1 = en(-1);
// 1) Lleva Ana, pero hoy dijo «No puedo» y lo cogió Bea → el aviso va a Bea
alarma('a1', { kind: 'events', title: 'T1 llevar', body: '', notify: ['ana'], lead: 30, role: 'resp', date: hace2.date, hm: hace2.hm, off: 0 }, { cambios: { [`${hace2.date}|resp`]: 'bea' } });
// 2) «A la hora» dentro de 3 minutos → se manda ya (mejor un poco antes que tarde)
alarma('a2', { kind: 'events', title: 'T2 a la hora', body: '', notify: ['car'], lead: 0, role: 'resp', date: dentro3.date, hm: dentro3.hm, off: 0 });
// 3) «30 min antes» dentro de 3 minutos → todavía no
alarma('a3', { kind: 'events', title: 'T3 todavía no', body: '', notify: ['car'], lead: 30, role: 'resp', date: dentro3.date, hm: dentro3.hm, off: 0 });
// 4) Aviso «el día antes» para quien recoge mañana; mañana falta quien recoja → no se avisa a nadie
alarma('a4', { kind: 'events', title: 'T4 falta alguien', body: '', notify: ['bea'], lead: 1440, role: 'pick', date: hace1.date, hm: hace1.hm, off: -1 }, { cambios: { [`${addDays(hace1.date, 1)}|pick`]: '' } });
// 5) El día antes, sin cambios → a quien recoge
alarma('a5', { kind: 'events', title: 'T5 dia antes', body: '', notify: ['bea'], lead: 1440, role: 'pick', date: hace1.date, hm: hace1.hm, off: -1 });
// 6) Medicamento que terminó ayer → no
alarma('a6', { kind: 'meds', title: 'T6 terminado', body: '', notify: ['ana'], lead: 30, until: addDays(hoy, -1), date: hace1.date, hm: hace1.hm, off: 0 });
// 7) Actividad que mañana no se hace (festivo), aviso el día antes → no
alarma('a7', { kind: 'events', title: 'T7 no se hace', body: '', notify: ['ana'], lead: 1440, role: 'resp', date: hace1.date, hm: hace1.hm, off: -1 }, { skip: [addDays(hace1.date, 1)] });
// 8) Aviso antiguo (sin «lead» ni «role») → como siempre
alarma('a8', { kind: 'tasks', title: 'T8 antiguo', body: '', notify: ['car'], date: hace2.date, hm: hace2.hm });
// 9) Alguien pide entrar con el código general → aviso a la administradora (Ana)
b.set(db.doc(`families/${F}/solicitudes/zoe`), { name: 'Zoe', color: '#000', joinCode: 'X', at: FieldValue.serverTimestamp(), avisado: false });
// 10) Resumen del día (Plus): Bea lo pidió para esta hora y hoy lleva a Leo a natación; Carlos no lo pidió
const resu = en(-2);
b.set(db.doc(`families/${F}/members/bea`), { name: 'Bea', admin: false, virtual: false, resumen: resu.hm, resumenKey: `${TZ}|${resu.hm}` });
b.set(db.doc(`families/${F}/members/leo`), { name: 'Leo', admin: false, virtual: true });
b.set(db.doc(`families/${F}/events/nata`), { title: 'Natación', days: [resu.dow], time: '17:30', end: '18:30', who: ['leo'], resp: 'bea', by: 'ana' });
b.set(db.doc(`families/${F}/tasks/t1`), { title: 'Poner la lavadora', who: 'bea', days: [resu.dow], time: '20:00', done: {}, by: 'ana' });
await b.commit();

const salida = execFileSync('node', ['scripts/avisos.mjs', '--prueba'], { env: { ...process.env, FIREBASE_PROJECT: 'demo-nido' }, encoding: 'utf8' });
console.log(salida);
const a = (quien, titulo) => salida.split('\n').some((l) => l.includes(`· ${quien} ← ${titulo}`));
const res = [
  ['«No puedo»: el aviso de hoy va a Bea', a('Bea', 'T1 llevar') && !a('Ana', 'T1 llevar')],
  ['«A la hora» dentro de 3 min: sale ya', a('Carlos', 'T2 a la hora')],
  ['«30 min antes» dentro de 3 min: todavía no', !salida.includes('T3 todavía no')],
  ['El día antes y mañana falta alguien: no se avisa a nadie', !salida.includes('T4 falta alguien')],
  ['El día antes: avisa a quien recoge', a('Bea', 'Mañana') || a('Bea', 'T5 dia antes')],
  ['Medicamento terminado: no avisa', !salida.includes('T6 terminado')],
  ['Mañana no se hace: no avisa el día antes', !salida.includes('T7 no se hace')],
  ['Aviso antiguo (sin opciones nuevas): llega igual', a('Carlos', 'T8 antiguo')],
  ['Solicitud para entrar: avisa a la administradora', a('Ana', 'Quiere entrar en Familia Avisos')],
  ['…y no a quien no administra', !a('Bea', 'Quiere entrar')],
  ['Resumen del día: le llega a Bea con lo que tiene hoy', salida.split('\n').some((l) => l.includes('· Bea ← Tu día') && l.includes('17:30 Natación: llevas tú a Leo') && l.includes('20:00 Tarea: Poner la lavadora'))],
  ['…y no a quien no lo pidió', !a('Carlos', 'Tu día') && !a('Ana', 'Tu día')],
];
for (const [t, ok] of res) console.log(`${ok ? '✔' : '✘'} ${t}`);
const mal = res.filter((r) => !r[1]);
console.log(`\nEnvío de avisos: ${res.length - mal.length} de ${res.length} bien.`);
process.exit(mal.length ? 1 : 0);
