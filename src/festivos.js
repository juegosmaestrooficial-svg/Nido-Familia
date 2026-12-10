// Festivos oficiales (nacionales y autonómicos) por comunidad.
// Fuente: calendario de fiestas laborales publicado en el Boletín Oficial de Cantabria (BOC)
// para 2026 (resolución de 11-12-2025) y 2027 (Orden IND/29/2026, BOC 15-07-2026).
// Cada año hay que añadir el siguiente cuando se publique (suele salir en verano/otoño).
// Los festivos locales del municipio y los días sin cole los añade cada familia desde Ajustes.

export const REGIONES = {
  'ES-CB': 'Cantabria',
  '': 'Otra comunidad (solo los festivos que añadáis)',
};

export const FESTIVOS = {
  'ES-CB': {
    '2026-01-01': 'Año Nuevo',
    '2026-01-06': 'Epifanía del Señor',
    '2026-04-02': 'Jueves Santo',
    '2026-04-03': 'Viernes Santo',
    '2026-05-01': 'Fiesta del Trabajo',
    '2026-07-28': 'Día de las Instituciones de Cantabria',
    '2026-08-15': 'Asunción de la Virgen',
    '2026-09-15': 'La Bien Aparecida',
    '2026-10-12': 'Fiesta Nacional de España',
    '2026-12-07': 'Día de la Constitución (se pasa al lunes)',
    '2026-12-08': 'Inmaculada Concepción',
    '2026-12-25': 'Navidad',
    '2027-01-01': 'Año Nuevo',
    '2027-01-06': 'Epifanía del Señor',
    '2027-03-25': 'Jueves Santo',
    '2027-03-26': 'Viernes Santo',
    '2027-05-01': 'Fiesta del Trabajo',
    '2027-07-28': 'Día de las Instituciones de Cantabria',
    '2027-09-15': 'La Bien Aparecida',
    '2027-10-12': 'Fiesta Nacional de España',
    '2027-11-01': 'Todos los Santos',
    '2027-12-06': 'Día de la Constitución',
    '2027-12-08': 'Inmaculada Concepción',
    '2027-12-25': 'Navidad',
  },
};

/** Festivos propios de la familia (locales, sin cole): [{date, hasta?, name, tipo}] → ¿cae en f? */
const enRango = (x, f) => f >= x.date && f <= (x.hasta || x.date);

/** ¿Qué es el día f (AAAA-MM-DD)? null si es un día normal. tipo: 'festivo' | 'nocole'. */
export function festivoDe(f, region, propios = []) {
  const p = propios.find((x) => x.tipo !== 'nocole' && enRango(x, f));
  if (p) return { name: p.name || 'Festivo local', tipo: 'festivo' };
  const o = FESTIVOS[region]?.[f];
  if (o) return { name: o, tipo: 'festivo' };
  const c = propios.find((x) => x.tipo === 'nocole' && enRango(x, f));
  if (c) return { name: c.name || 'No hay cole', tipo: 'nocole' };
  return null;
}
