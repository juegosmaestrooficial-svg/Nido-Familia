// Festivos oficiales (nacionales y autonómicos) por comunidad.
//
// 2027: Resolución de 8 de octubre de 2026, de la Dirección General de Trabajo, por la que se publica
//       la relación de fiestas laborales para el año 2027 (BOE de 13 de octubre de 2026, BOE-A-2026-21254).
//       Notas del anexo: islas de Canarias (Decreto 115/2026, BOC de 3 de julio de 2026) y
//       Arán (Orden EMT/52/2026, DOGC de 1 de abril de 2026: el Lunes de Pascua se cambia por el 17 de junio).
// 2026: solo Cantabria (BOC), que era la única comunidad de la app hasta ahora.
// Cada año hay que añadir el siguiente cuando salga en el BOE (suele ser en octubre).
// Los festivos locales del municipio y los días sin cole los añade cada familia desde Ajustes.

/** Comunidades y ciudades autónomas (código ISO 3166-2). */
export const COMUNIDADES = {
  'ES-AN': 'Andalucía', 'ES-AR': 'Aragón', 'ES-AS': 'Asturias', 'ES-IB': 'Illes Balears', 'ES-CN': 'Canarias',
  'ES-CB': 'Cantabria', 'ES-CM': 'Castilla-La Mancha', 'ES-CL': 'Castilla y León', 'ES-CT': 'Cataluña',
  'ES-VC': 'Comunitat Valenciana', 'ES-EX': 'Extremadura', 'ES-GA': 'Galicia', 'ES-MD': 'Comunidad de Madrid',
  'ES-MC': 'Región de Murcia', 'ES-NC': 'Navarra', 'ES-PV': 'País Vasco', 'ES-RI': 'La Rioja',
  'ES-CE': 'Ceuta', 'ES-ML': 'Melilla',
};
/** Zonas dentro de una comunidad que tienen festivos propios. */
export const ZONAS = {
  'ES-CN': { TF: 'Tenerife', GC: 'Gran Canaria', LZ: 'Lanzarote y La Graciosa', FV: 'Fuerteventura', LP: 'La Palma', GO: 'La Gomera', EH: 'El Hierro' },
  'ES-CT': { '': 'Resto de Cataluña', ARAN: "Val d'Aran" },
};
/** Nombre completo de una región guardada en el grupo ("ES-CN-TF" → "Canarias · Tenerife"). */
export function nombreRegion(r) {
  if (!r) return 'Ninguna (solo los festivos que añadáis)';
  const [c, z] = partes(r);
  const n = COMUNIDADES[c] || 'Cantabria';
  return ZONAS[c] && z ? `${n} · ${ZONAS[c][z]}` : n;
}
/** "ES-CN-TF" → ["ES-CN", "TF"] */
export const partes = (r) => { const p = String(r || '').split('-'); return [p.slice(0, 2).join('-'), p[2] || '']; };
/** Canarias necesita isla. */
export const faltaZona = (r) => { const [c, z] = partes(r); return c === 'ES-CN' && !z; };

// ---- 2027 (BOE-A-2026-21254) ----
const NAC_2027 = {
  '2027-01-01': 'Año Nuevo', '2027-01-06': 'Epifanía del Señor', '2027-03-26': 'Viernes Santo',
  '2027-05-01': 'Fiesta del Trabajo', '2027-10-12': 'Fiesta Nacional de España', '2027-11-01': 'Todos los Santos',
  '2027-12-06': 'Día de la Constitución Española', '2027-12-08': 'Inmaculada Concepción', '2027-12-25': 'Natividad del Señor',
};
const JS = ['2027-03-25', 'Jueves Santo'], SJ = ['2027-03-19', 'San José'], LP = ['2027-03-29', 'Lunes de Pascua'];
const ASUN = ['2027-08-16', 'Lunes siguiente a la Asunción de la Virgen'];
const PROPIOS_2027 = {
  'ES-AN': [['2027-03-01', 'Día de Andalucía'], JS, ASUN],
  'ES-AR': [JS, ['2027-04-23', 'San Jorge / Día de Aragón'], ASUN],
  'ES-AS': [JS, ASUN, ['2027-09-08', 'Día de Asturias']],
  'ES-IB': [['2027-03-01', 'Día de les Illes Balears'], JS, LP],
  'ES-CN': [JS, ASUN],
  'ES-CB': [JS, ['2027-07-28', 'Día de las Instituciones de Cantabria'], ['2027-09-15', 'La Bien Aparecida']],
  'ES-CM': [JS, ['2027-05-27', 'Corpus Christi'], ['2027-05-31', 'Día de Castilla-La Mancha']],
  'ES-CL': [JS, ['2027-04-23', 'Fiesta de Castilla y León'], ASUN],
  'ES-CT': [LP, ['2027-06-24', 'San Juan'], ['2027-09-11', 'Fiesta Nacional de Cataluña']],
  'ES-VC': [SJ, LP, ['2027-10-09', 'Día de la Comunitat Valenciana']],
  'ES-EX': [JS, ['2027-09-08', 'Día de Extremadura'], ['2027-10-11', 'Lunes (en lugar del 15 de agosto)']],
  'ES-GA': [SJ, JS, ['2027-05-17', 'Día de las Letras Gallegas']],
  'ES-MD': [SJ, JS, ASUN],
  'ES-MC': [SJ, JS, ['2027-06-09', 'Día de la Región de Murcia']],
  'ES-NC': [SJ, JS, LP],
  'ES-PV': [JS, LP, ['2027-10-07', 'Aniversario del primer Gobierno Vasco']],
  'ES-RI': [JS, LP, ['2027-06-09', 'Día de La Rioja']],
  'ES-CE': [JS, ['2027-05-17', 'Fiesta del Sacrificio (Eid al-Adha)'], ['2027-08-05', 'Nuestra Señora de África']],
  'ES-ML': [['2027-03-10', 'Fiesta del Eid Fitr'], JS, ['2027-05-17', 'Fiesta del Sacrificio (Eid al-Adha)']],
};
/** Cambios por zona: añade [fecha, nombre] y quita fechas. */
const ZONA_2027 = {
  'ES-CN-TF': { mas: [['2027-02-02', 'Fiesta insular: Virgen de la Candelaria']] },
  'ES-CN-GC': { mas: [['2027-09-08', 'Fiesta insular: Nuestra Señora del Pino']] },
  'ES-CN-LZ': { mas: [['2027-09-15', 'Fiesta insular de Lanzarote y La Graciosa']] },
  'ES-CN-FV': { mas: [['2027-09-17', 'Fiesta insular: Nuestra Señora de la Peña']] },
  'ES-CN-LP': { mas: [['2027-08-05', 'Fiesta insular: Nuestra Señora de las Nieves']] },
  'ES-CN-GO': { mas: [['2027-10-04', 'Fiesta insular: Nuestra Señora de Guadalupe']] },
  'ES-CN-EH': { mas: [['2027-09-24', 'Fiesta insular: Nuestra Señora de los Reyes']] },
  'ES-CT-ARAN': { quita: ['2027-03-29'], mas: [['2027-06-17', 'Fiesta de Arán']] },
};

// ---- 2026: Cantabria (BOC, resolución de 11-12-2025) ----
const CB_2026 = {
  '2026-01-01': 'Año Nuevo', '2026-01-06': 'Epifanía del Señor', '2026-04-02': 'Jueves Santo', '2026-04-03': 'Viernes Santo',
  '2026-05-01': 'Fiesta del Trabajo', '2026-07-28': 'Día de las Instituciones de Cantabria', '2026-08-15': 'Asunción de la Virgen',
  '2026-09-15': 'La Bien Aparecida', '2026-10-12': 'Fiesta Nacional de España', '2026-12-07': 'Día de la Constitución (se pasa al lunes)',
  '2026-12-08': 'Inmaculada Concepción', '2026-12-25': 'Navidad',
};

const cache = new Map();
/** Todos los festivos oficiales de una región: { 'AAAA-MM-DD': nombre }. */
export function festivosDe(region) {
  if (!region) return {};
  if (cache.has(region)) return cache.get(region);
  const [c] = partes(region);
  if (!COMUNIDADES[c]) return {};
  const out = { ...(c === 'ES-CB' ? CB_2026 : {}), ...NAC_2027 };
  for (const [f, n] of PROPIOS_2027[c] || []) out[f] = n;
  const z = ZONA_2027[region];
  if (z) { for (const f of z.quita || []) delete out[f]; for (const [f, n] of z.mas || []) out[f] = n; }
  cache.set(region, out);
  return out;
}

/** Festivos propios de la familia (locales, sin cole): [{date, hasta?, name, tipo}] → ¿cae en f? */
const enRango = (x, f) => f >= x.date && f <= (x.hasta || x.date);

/** ¿Qué es el día f (AAAA-MM-DD)? null si es un día normal. tipo: 'festivo' | 'nocole'. */
export function festivoDe(f, region, propios = []) {
  const p = propios.find((x) => x.tipo !== 'nocole' && enRango(x, f));
  if (p) return { name: p.name || 'Festivo local', tipo: 'festivo' };
  const o = festivosDe(region)[f];
  if (o) return { name: o, tipo: 'festivo' };
  const c = propios.find((x) => x.tipo === 'nocole' && enRango(x, f));
  if (c) return { name: c.name || 'No hay cole', tipo: 'nocole' };
  return null;
}
