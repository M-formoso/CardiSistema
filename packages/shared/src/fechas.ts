/**
 * Fechas contables de Cardi.
 *
 * Regla única del sistema:
 * - Las fechas de calendario (fecha de un movimiento, vencimiento, ingreso,
 *   semana de una certificación…) son columnas `@db.Date`: un día, sin hora.
 *   Viajan como "YYYY-MM-DD" y, cuando Prisma las devuelve, como
 *   "YYYY-MM-DDT00:00:00.000Z". Ese día ES la fecha: se muestra tal cual y
 *   nunca se convierte de zona horaria (convertirla a hora argentina la corre
 *   al día anterior).
 * - "Hoy" se calcula siempre en hora de Córdoba. Con `new Date()` en UTC,
 *   entre las 21 y las 24 hs ya sería el día siguiente.
 *
 * Todas las funciones trabajan con strings "YYYY-MM-DD" para no depender de
 * la zona horaria de la máquina (navegador o servidor).
 */

export const ZONA_HORARIA = 'America/Argentina/Cordoba';

const FORMATO_ISO = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_HORARIA,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const SOLO_FECHA = /^(\d{4})-(\d{2})-(\d{2})(T00:00:00(\.0+)?Z)?$/;

/** Día de calendario en Córdoba para un instante (por defecto, ahora). */
export function hoyContable(ahora: Date = new Date()): string {
  return FORMATO_ISO.format(ahora);
}

/** Igual que hoyContable pero como Date a medianoche UTC, listo para `@db.Date`. */
export function hoyContableDate(ahora: Date = new Date()): Date {
  return fechaContableADate(hoyContable(ahora));
}

/** ¿Es una fecha de calendario ("YYYY-MM-DD" o medianoche UTC)? */
export function esFechaContable(valor: string): boolean {
  return SOLO_FECHA.test(valor);
}

/**
 * Normaliza una fecha de calendario a "YYYY-MM-DD". Acepta el string que
 * manda el formulario, el ISO que devuelve Prisma o un Date de una columna
 * `@db.Date` (medianoche UTC).
 */
export function fechaContable(valor: string | Date): string {
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  const m = SOLO_FECHA.exec(valor);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  // Un timestamp con hora: se toma el día en Córdoba.
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) throw new Error(`Fecha inválida: ${valor}`);
  return hoyContable(d);
}

/** "YYYY-MM-DD" → Date a medianoche UTC (lo que guarda `@db.Date`). */
export function fechaContableADate(iso: string): Date {
  const [y, m, d] = fechaContable(iso).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** "dd/MM/yyyy" (o "dd/MM" sin año) de una fecha de calendario. */
export function formatearFechaContable(valor: string | Date, conAnio = true): string {
  const [y, m, d] = fechaContable(valor).split('-');
  return conAnio ? `${d}/${m}/${y}` : `${d}/${m}`;
}

/** Suma (o resta) días a una fecha de calendario. */
export function sumarDias(iso: string, dias: number): string {
  const d = fechaContableADate(iso);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Día de la semana: 0 = domingo … 6 = sábado. */
export function diaDeSemana(iso: string): number {
  return fechaContableADate(iso).getUTCDay();
}

/** Lunes de la semana de esa fecha (la semana arranca el lunes). */
export function lunesDeSemana(iso: string): string {
  const dow = diaDeSemana(iso);
  return sumarDias(iso, dow === 0 ? -6 : 1 - dow);
}
