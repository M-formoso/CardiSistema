/**
 * Lógica pura del panel de analítica de gastos.
 *
 * El backend devuelve un "hecho" por imputación de cada egreso confirmado del
 * período. Acá se enriquecen, se filtran (filtros cruzados: cada gráfico ignora
 * el filtro de su propia dimensión para que se pueda saltar de una obra a otra
 * con un clic) y se agrupan por dimensión o por tiempo.
 */
import type { AnaliticaGastos, HechoGasto, MedioPago } from '@/services/reportesService';

export type Moneda = 'ARS' | 'USD';

export const SIN_OBRA = '__sin_obra__';
export const SIN_CATEGORIA = '__sin_cat__';
export const SIN_BENEFICIARIO = '__sin_benef__';
export const SIN_CLIENTE = '__sin_cliente__';
export const OTROS = '__otros__';

/** Dimensiones por las que se puede filtrar y agrupar. */
export type Dimension =
  | 'obra'
  | 'categoria'
  | 'beneficiario'
  | 'tipoBeneficiario'
  | 'medio'
  | 'caja'
  | 'cliente';

export const DIMENSIONES: Dimension[] = [
  'obra',
  'categoria',
  'beneficiario',
  'tipoBeneficiario',
  'medio',
  'caja',
  'cliente',
];

export const ETIQUETA_DIMENSION: Record<Dimension, string> = {
  obra: 'Obra',
  categoria: 'Categoría',
  beneficiario: 'Beneficiario',
  tipoBeneficiario: 'Tipo de beneficiario',
  medio: 'Medio de pago',
  caja: 'Caja',
  cliente: 'Cliente',
};

export type Filtros = Record<Dimension, string[]>;

export const FILTROS_VACIOS: Filtros = {
  obra: [],
  categoria: [],
  beneficiario: [],
  tipoBeneficiario: [],
  medio: [],
  caja: [],
  cliente: [],
};

/** Hecho con todas las claves de dimensión resueltas (sin nulls). */
export type Hecho = {
  movimientoId: string;
  fecha: string; // YYYY-MM-DD
  descripcion: string | null;
  ars: number;
  usd: number;
  claves: Record<Dimension, string>;
};

const ETIQUETA_MEDIO: Record<MedioPago, string> = {
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia',
  CHEQUE_PROPIO: 'Cheque propio',
  CHEQUE_TERCERO: 'Cheque de tercero',
};

const ETIQUETA_TIPO_BENEFICIARIO: Record<string, string> = {
  EMPLEADO: 'Empleados',
  CONTRATISTA: 'Contratistas',
  PROVEEDOR: 'Proveedores',
  PROFESIONAL: 'Profesionales',
  EMPRESA_PAGADORA: 'Empresas',
  OTRO: 'Otros',
  [SIN_BENEFICIARIO]: 'Sin beneficiario',
};

/** Diccionario id → nombre por dimensión, para etiquetas de gráficos y chips. */
export type Diccionario = Record<Dimension, Map<string, string>>;

export function construirDiccionario(data: AnaliticaGastos): Diccionario {
  const obra = new Map(data.obras.map((o) => [o.id, o.nombre]));
  obra.set(SIN_OBRA, 'Sin obra');
  const categoria = new Map(data.categorias.map((c) => [c.id, c.nombre]));
  categoria.set(SIN_CATEGORIA, 'Sin categoría');
  const beneficiario = new Map(data.beneficiarios.map((b) => [b.id, b.nombre]));
  beneficiario.set(SIN_BENEFICIARIO, 'Sin beneficiario');
  const tipoBeneficiario = new Map(Object.entries(ETIQUETA_TIPO_BENEFICIARIO));
  const medio = new Map(Object.entries(ETIQUETA_MEDIO));
  const caja = new Map(data.cajas.map((c) => [c.id, c.nombre]));
  const cliente = new Map(data.clientes.map((c) => [c.id, c.nombre]));
  cliente.set(SIN_CLIENTE, 'Sin cliente');
  for (const m of [obra, categoria, beneficiario, tipoBeneficiario, medio, caja, cliente]) {
    m.set(OTROS, 'Otros');
  }
  return { obra, categoria, beneficiario, tipoBeneficiario, medio, caja, cliente };
}

export function enriquecer(data: AnaliticaGastos): Hecho[] {
  const tipoBenef = new Map(data.beneficiarios.map((b) => [b.id, b.tipo]));
  const clienteDeObra = new Map(data.obras.map((o) => [o.id, o.clienteId]));
  return data.hechos.map((h: HechoGasto) => ({
    movimientoId: h.m,
    fecha: h.f,
    descripcion: h.d,
    ars: h.ars,
    usd: h.usd,
    claves: {
      obra: h.o ?? SIN_OBRA,
      categoria: h.c ?? SIN_CATEGORIA,
      beneficiario: h.b ?? SIN_BENEFICIARIO,
      tipoBeneficiario: (h.b && tipoBenef.get(h.b)) || SIN_BENEFICIARIO,
      medio: h.p,
      caja: h.j,
      cliente: (h.o && clienteDeObra.get(h.o)) || SIN_CLIENTE,
    },
  }));
}

export function monto(h: Hecho, moneda: Moneda): number {
  return moneda === 'ARS' ? h.ars : h.usd;
}

/**
 * Filtra por período y por cada dimensión con selección. `excepto` deja
 * afuera el filtro de una dimensión (filtro cruzado).
 */
export function filtrar(
  hechos: Hecho[],
  filtros: Filtros,
  rango: { desde: string; hasta: string },
  excepto?: Dimension,
): Hecho[] {
  const activos = DIMENSIONES.filter((d) => d !== excepto && filtros[d].length > 0).map(
    (d) => [d, new Set(filtros[d])] as const,
  );
  return hechos.filter((h) => {
    if (h.fecha < rango.desde || h.fecha > rango.hasta) return false;
    for (const [d, set] of activos) {
      if (!set.has(h.claves[d])) return false;
    }
    return true;
  });
}

export type Grupo = { clave: string; nombre: string; valor: number; movimientos: number };

/** Agrupa por dimensión y ordena de mayor a menor. */
export function agrupar(
  hechos: Hecho[],
  dim: Dimension,
  moneda: Moneda,
  dic: Diccionario,
): Grupo[] {
  const map = new Map<string, { valor: number; movs: Set<string> }>();
  for (const h of hechos) {
    const k = h.claves[dim];
    let e = map.get(k);
    if (!e) {
      e = { valor: 0, movs: new Set() };
      map.set(k, e);
    }
    e.valor += monto(h, moneda);
    e.movs.add(h.movimientoId);
  }
  return [...map.entries()]
    .map(([clave, e]) => ({
      clave,
      nombre: dic[dim].get(clave) ?? 'Desconocido',
      valor: redondear(e.valor),
      movimientos: e.movs.size,
    }))
    .filter((g) => Math.abs(g.valor) >= 0.005)
    .sort((a, b) => b.valor - a.valor);
}

/** Deja los primeros `n` y agrupa el resto en "Otros". */
export function topConOtros(grupos: Grupo[], n: number): Grupo[] {
  if (grupos.length <= n + 1) return grupos;
  const top = grupos.slice(0, n);
  const resto = grupos.slice(n);
  return [
    ...top,
    {
      clave: OTROS,
      nombre: `Otros (${resto.length})`,
      valor: redondear(resto.reduce((a, g) => a + g.valor, 0)),
      movimientos: resto.reduce((a, g) => a + g.movimientos, 0),
    },
  ];
}

// ======================= Colores estables =======================

export const COLORES_SERIE = [
  'var(--viz-1)',
  'var(--viz-2)',
  'var(--viz-3)',
  'var(--viz-4)',
  'var(--viz-5)',
  'var(--viz-6)',
  'var(--viz-7)',
];
export const COLOR_OTROS = 'var(--viz-otros)';

/**
 * Asigna color por entidad según su peso en el contexto de los OTROS filtros
 * (filtro cruzado): elegir o sacar entidades de una dimensión nunca repinta a
 * las que quedan de esa dimensión. Más de 7 entidades → "Otros" gris.
 */
export function asignarColores(
  hechos: Hecho[],
  filtros: Filtros,
  rango: { desde: string; hasta: string },
  moneda: Moneda,
  dic: Diccionario,
): Record<Dimension, Map<string, string>> {
  const res = {} as Record<Dimension, Map<string, string>>;
  for (const d of DIMENSIONES) {
    const grupos = agrupar(filtrar(hechos, filtros, rango, d), d, moneda, dic);
    const m = new Map<string, string>();
    grupos.forEach((g, i) => m.set(g.clave, COLORES_SERIE[i] ?? COLOR_OTROS));
    m.set(OTROS, COLOR_OTROS);
    res[d] = m;
  }
  return res;
}

/**
 * Para un gráfico que muestra un subconjunto concreto de series: respeta los
 * colores ya asignados y le da un color libre a las que quedaron sin color.
 */
export function coloresParaSeries(
  claves: string[],
  base: Map<string, string>,
): (clave: string) => string {
  const usados = new Set<string>();
  const res = new Map<string, string>();
  for (const k of claves) {
    const c = base.get(k);
    if (k !== OTROS && c && c !== COLOR_OTROS && !usados.has(c)) {
      res.set(k, c);
      usados.add(c);
    }
  }
  const libres = COLORES_SERIE.filter((c) => !usados.has(c));
  for (const k of claves) {
    if (k === OTROS || res.has(k)) continue;
    res.set(k, libres.shift() ?? COLOR_OTROS);
  }
  return (k) => (k === OTROS ? COLOR_OTROS : res.get(k) ?? COLOR_OTROS);
}

// ======================= Series temporales =======================

export type Granularidad = 'dia' | 'semana' | 'mes';

export function granularidadSugerida(desde: string, hasta: string): Granularidad {
  const dias = diasEntre(desde, hasta);
  if (dias <= 45) return 'dia';
  if (dias <= 200) return 'semana';
  return 'mes';
}

/** Clave del bucket temporal (día, lunes de la semana o mes). */
export function claveTiempo(fecha: string, g: Granularidad): string {
  if (g === 'dia') return fecha;
  if (g === 'mes') return fecha.slice(0, 7);
  const d = parseFecha(fecha);
  const dow = (d.getUTCDay() + 6) % 7; // lunes = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return isoFecha(d);
}

/** Todos los buckets entre desde y hasta, sin huecos. */
export function bucketsTiempo(desde: string, hasta: string, g: Granularidad): string[] {
  const out: string[] = [];
  let cur = parseFecha(desde);
  const fin = parseFecha(hasta);
  let ultima = '';
  // Itera día a día; con rangos de un año son ~365 vueltas.
  while (cur <= fin) {
    const k = claveTiempo(isoFecha(cur), g);
    if (k !== ultima) {
      out.push(k);
      ultima = k;
    }
    cur = new Date(cur.getTime() + 86_400_000);
  }
  return out;
}

/** Rango de fechas real que cubre un bucket (recortado al período). */
export function rangoDeBucket(
  clave: string,
  g: Granularidad,
  limite: { desde: string; hasta: string },
): { desde: string; hasta: string } {
  let desde: string;
  let hasta: string;
  if (g === 'dia') {
    desde = hasta = clave;
  } else if (g === 'semana') {
    desde = clave;
    const d = parseFecha(clave);
    d.setUTCDate(d.getUTCDate() + 6);
    hasta = isoFecha(d);
  } else {
    desde = `${clave}-01`;
    const [y, m] = clave.split('-').map(Number);
    hasta = isoFecha(new Date(Date.UTC(y, m, 0)));
  }
  return {
    desde: desde < limite.desde ? limite.desde : desde,
    hasta: hasta > limite.hasta ? limite.hasta : hasta,
  };
}

export type FilaSerie = { clave: string; etiqueta: string; total: number } & Record<
  string,
  number | string
>;

/**
 * Serie temporal apilada por una dimensión (o sin apilar). Devuelve filas
 * listas para Recharts + la lista de series (top 7 + Otros).
 */
export function serieTemporal(
  hechos: Hecho[],
  opts: {
    desde: string;
    hasta: string;
    granularidad: Granularidad;
    moneda: Moneda;
    apilar: Dimension | null;
    acumulado: boolean;
    dic: Diccionario;
  },
): { filas: FilaSerie[]; series: Grupo[] } {
  const { granularidad: g, moneda, apilar, acumulado, dic } = opts;
  const buckets = bucketsTiempo(opts.desde, opts.hasta, g);

  let series: Grupo[] = [{ clave: 'total', nombre: 'Gasto', valor: 0, movimientos: 0 }];
  let claveSerie: (h: Hecho) => string = () => 'total';
  if (apilar) {
    series = topConOtros(agrupar(hechos, apilar, moneda, dic), 7);
    const visibles = new Set(series.map((s) => s.clave));
    claveSerie = (h) => (visibles.has(h.claves[apilar]) ? h.claves[apilar] : OTROS);
  }

  const idx = new Map(buckets.map((b, i) => [b, i]));
  const filas: FilaSerie[] = buckets.map((b) => {
    const fila: FilaSerie = { clave: b, etiqueta: etiquetaBucket(b, g), total: 0 };
    for (const s of series) fila[s.clave] = 0;
    return fila;
  });
  for (const h of hechos) {
    const i = idx.get(claveTiempo(h.fecha, g));
    if (i === undefined) continue;
    const fila = filas[i];
    const k = claveSerie(h);
    const v = monto(h, moneda);
    fila[k] = (fila[k] as number) + v;
    fila.total += v;
  }
  if (acumulado) {
    for (let i = 1; i < filas.length; i++) {
      for (const s of series) {
        filas[i][s.clave] = (filas[i][s.clave] as number) + (filas[i - 1][s.clave] as number);
      }
      filas[i].total += filas[i - 1].total;
    }
  }
  for (const f of filas) {
    for (const s of series) f[s.clave] = redondear(f[s.clave] as number);
    f.total = redondear(f.total);
  }
  return { filas, series };
}

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export function etiquetaBucket(clave: string, g: Granularidad): string {
  if (g === 'mes') {
    const [y, m] = clave.split('-');
    return `${MESES[Number(m) - 1]} ${y.slice(2)}`;
  }
  const [, m, d] = clave.split('-');
  return g === 'semana' ? `Sem ${Number(d)} ${MESES[Number(m) - 1]}` : `${Number(d)} ${MESES[Number(m) - 1]}`;
}

// ======================= Matriz obra × categoría =======================

export type Matriz = {
  filas: Grupo[];
  columnas: Grupo[];
  celdas: Map<string, number>; // `${fila}|${col}` → valor
  max: number;
};

export function matriz(
  hechos: Hecho[],
  filaDim: Dimension,
  colDim: Dimension,
  moneda: Moneda,
  dic: Diccionario,
  maxFilas = 10,
  maxCols = 7,
): Matriz {
  const filas = topConOtros(agrupar(hechos, filaDim, moneda, dic), maxFilas);
  const columnas = topConOtros(agrupar(hechos, colDim, moneda, dic), maxCols);
  const fset = new Set(filas.map((f) => f.clave));
  const cset = new Set(columnas.map((c) => c.clave));
  const celdas = new Map<string, number>();
  for (const h of hechos) {
    const f = fset.has(h.claves[filaDim]) ? h.claves[filaDim] : OTROS;
    const c = cset.has(h.claves[colDim]) ? h.claves[colDim] : OTROS;
    const k = `${f}|${c}`;
    celdas.set(k, (celdas.get(k) ?? 0) + monto(h, moneda));
  }
  let max = 0;
  for (const v of celdas.values()) max = Math.max(max, v);
  return { filas, columnas, celdas, max };
}

// ======================= Fechas y números =======================

export function parseFecha(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function isoFecha(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function diasEntre(desde: string, hasta: string): number {
  return Math.round((parseFecha(hasta).getTime() - parseFecha(desde).getTime()) / 86_400_000) + 1;
}

export function sumarDias(iso: string, dias: number): string {
  const d = parseFecha(iso);
  d.setUTCDate(d.getUTCDate() + dias);
  return isoFecha(d);
}

/** Período anterior de igual largo, pegado al actual. */
export function periodoAnterior(desde: string, hasta: string): { desde: string; hasta: string } {
  const n = diasEntre(desde, hasta);
  return { desde: sumarDias(desde, -n), hasta: sumarDias(desde, -1) };
}

export function formatearFechaCorta(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function redondear(n: number): number {
  return Math.round(n * 100) / 100;
}

const UNO_DECIMAL = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
const ENTERO = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });

/** "$ 12,3 M" / "US$ 8,4 k" — para ejes y etiquetas cortas. */
export function formatearCompacto(n: number, moneda: Moneda): string {
  const signo = n < 0 ? '-' : '';
  const a = Math.abs(n);
  let txt: string;
  if (a >= 1_000_000) txt = `${UNO_DECIMAL.format(a / 1_000_000)} M`;
  else if (a >= 1_000) txt = `${UNO_DECIMAL.format(a / 1_000)} k`;
  else txt = ENTERO.format(a);
  return `${moneda === 'ARS' ? '$' : 'US$'} ${signo}${txt}`;
}

export function porcentaje(parte: number, total: number): string {
  if (!total) return '0%';
  const p = (parte / total) * 100;
  return `${p < 10 ? p.toFixed(1) : p.toFixed(0)}%`.replace('.', ',');
}
