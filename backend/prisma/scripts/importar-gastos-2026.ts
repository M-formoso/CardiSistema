/**
 * Importador de gastos 2026 — reunión Marcelo 2026-12-17.
 *
 * Lee `migracion/originales/gastos-2026.csv` (exportado de la solapa
 * "gastos 2026" del sheet del cliente) y crea en la DB:
 *   - Obras faltantes (las conocidas de la planilla no listadas en el seed)
 *   - Categorías "directas" (EPEC, Claro, UOCRA, Javier Seg&Hig, Casa Santos…)
 *   - Beneficiarios de contratistas, dueños y empleados específicos
 *   - 1526 movimientos EGRESO en "Caja Efectivo", todos con origen=MIGRACION
 *
 * Lineamientos del cliente (acta 2026-12-17):
 *   - Medio de pago: EFECTIVO para todos. Todos los movimientos van a la
 *     "Caja Efectivo" que ya existe. La caja va a quedar en negativo; el
 *     cliente luego hace un ingreso de compensación.
 *   - Categoría = nombre directo (ej. "EPEC", no "Impuestos + beneficiario
 *     EPEC"). La descripción original de la planilla queda en `descripcion`.
 *   - Obra: EMPRESA → obra "General" (tipo GENERAL).
 *   - Obras nuevas activas: Kempes, Derqui, Riego.
 *   - Obras nuevas inactivas: Galileo, Mirar, Galpones Oyola-Picardi, Tucumán.
 *   - Mapeos: "Casa Daniel"→"Casa Dani", "STEFANO 8"→"Stefano VIII",
 *     "DERQUI"→"Derqui", "RIEGO"→"Riego", "DROMA"→"Droma",
 *     "BUENA VISTA 4"→"Buena Vista 4".
 *
 * Uso:
 *   pnpm --filter @cardi/backend exec ts-node \
 *     prisma/scripts/importar-gastos-2026.ts --report       (sin tocar DB)
 *   pnpm --filter @cardi/backend exec ts-node \
 *     prisma/scripts/importar-gastos-2026.ts --dry-run      (lookup contra DB)
 *   pnpm --filter @cardi/backend exec ts-node \
 *     prisma/scripts/importar-gastos-2026.ts --execute      (inserta)
 */

import { PrismaClient, Prisma, TipoBeneficiario } from '@prisma/client';
import * as fs from 'node:fs';
import * as path from 'node:path';

const prisma = new PrismaClient();
const CSV_PATH = path.resolve(__dirname, '../../../migracion/originales/gastos-2026.csv');

type Fila = {
  linea: number; // nº de fila original (para trazabilidad)
  fecha: string; // "DD-MM" tal cual
  obraRaw: string;
  descripcion: string;
  montoARS: number;
  cotizacion: number;
  tipoRaw: string;
  catRaw: string;
  detRaw: string;
};

// ============================================================================
// PARSER CSV
// ============================================================================

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let i = 0, cur = '', inQ = false;
  while (i < line.length) {
    const c = line[i];
    if (inQ) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i += 2; continue; }
      if (c === '"') { inQ = false; i++; continue; }
      cur += c; i++;
    } else {
      if (c === '"') { inQ = true; i++; continue; }
      if (c === ',') { out.push(cur); cur = ''; i++; continue; }
      cur += c; i++;
    }
  }
  out.push(cur);
  return out;
}

function limpiar(s: string): string {
  return (s ?? '').trim();
}

function parseMonto(s: string): number {
  // "$1.280.625" → 1280625 ; "$1,500" → 1500 ; "$1.510,00" → 1510
  const clean = limpiar(s).replace(/\$/g, '').replace(/\s/g, '');
  if (!clean) return 0;
  // Formato AR: punto = miles, coma = decimal.
  const ptCount = (clean.match(/\./g) || []).length;
  const cmCount = (clean.match(/,/g) || []).length;
  let normal: string;
  if (cmCount > 0) {
    // Hay coma → es decimal. Quito puntos (miles) y cambio coma por punto.
    normal = clean.replace(/\./g, '').replace(',', '.');
  } else {
    // Sin coma: los puntos son separador de miles.
    normal = clean.replace(/\./g, '');
  }
  const n = Number(normal);
  return Number.isFinite(n) ? n : 0;
}

/**
 * "02-01" → 2026-01-02. El año es siempre 2026 (asumción del cliente).
 * Formato tolerante: "2-01", "02-01", "02-1" también andan.
 */
function parseFecha(s: string): Date | null {
  const m = limpiar(s).match(/^(\d{1,2})-(\d{1,2})$/);
  if (!m) return null;
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return null;
  return new Date(Date.UTC(2026, mes - 1, dia));
}

function leerCsv(): Fila[] {
  if (!fs.existsSync(CSV_PATH)) {
    throw new Error(`No existe el CSV: ${CSV_PATH}`);
  }
  const txt = fs.readFileSync(CSV_PATH, 'utf-8');
  const lines = txt.split(/\r?\n/);
  const filas: Fila[] = [];
  for (let i = 3; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const cols = parseCsvLine(line);
    const fecha = limpiar(cols[0]);
    const monto = parseMonto(cols[3] ?? '');
    // Filtro: filas separadoras (sin monto o sin fecha) se saltan.
    if (!fecha || monto <= 0) continue;
    filas.push({
      linea: i + 1,
      fecha,
      obraRaw: limpiar(cols[1]),
      descripcion: limpiar(cols[2]),
      montoARS: monto,
      cotizacion: parseMonto(cols[4] ?? '0'),
      tipoRaw: limpiar(cols[6]).toUpperCase(),
      catRaw: limpiar(cols[7]).toUpperCase(),
      detRaw: limpiar(cols[8]).toUpperCase(),
    });
  }
  return filas;
}

// ============================================================================
// NORMALIZACIÓN
// ============================================================================

/** Mapeo obra de la planilla → nombre exacto en el sistema. */
const OBRA_ALIAS: Record<string, string> = {
  EMPRESA: 'General',
  DROMA: 'Droma',
  'BUENA VISTA 4': 'Buena Vista 4',
  'STEFANO 8': 'Stefano VIII',
  'CASA DANIEL': 'Casa Dani',
  DERQUI: 'Derqui',
  RIEGO: 'Riego',
};

/** Obras nuevas (no estaban en el seed). Activo vs inactivo según acuerdo. */
const OBRAS_A_CREAR: Array<{ nombre: string; activo: boolean }> = [
  { nombre: 'Kempes', activo: true },
  { nombre: 'Derqui', activo: true },
  { nombre: 'Riego', activo: true },
  { nombre: 'Galileo', activo: false },
  { nombre: 'Mirar', activo: false },
  { nombre: 'Galpones Oyola-Picardi', activo: false },
  { nombre: 'Tucumán', activo: false },
];

function normalizarObra(raw: string): string {
  const up = raw.toUpperCase();
  if (OBRA_ALIAS[up]) return OBRA_ALIAS[up];
  // Casos exactos: respetar capitalización del seed.
  const exactos: Record<string, string> = {
    'MON PETIT': 'Mon Petit',
    'RIALTO COMPLEJO': 'Rialto Complejo',
    'GENERAL PAZ': 'General Paz',
    'TIERRA ALTA': 'Tierra Alta',
    BOWUER: 'Bower',
    JOULE: 'Joule',
    WO: 'Wo',
    NAMBA: 'Namba',
    KEMPES: 'Kempes',
    GALILEO: 'Galileo',
    MIRAR: 'Mirar',
    'GALPONES OYOLA - PICARDI': 'Galpones Oyola-Picardi',
    TUCUMAN: 'Tucumán',
  };
  if (exactos[up]) return exactos[up];
  // Fallback: capitalizar palabras.
  return raw
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Categorías "directas" extraídas de la planilla. Se crean con tipo según la
 * columna "Tipo" de la planilla. Las categorías SERVICIO / PROVEEDOR son
 * nombres directos (EPEC, Casa Santos, etc.) — reunión Marcelo 2026-12-17.
 */
const CAT_TIPO: Record<string, 'SERVICIO' | 'PROVEEDOR' | 'GENERAL' | 'MANO_DE_OBRA'> = {
  // Servicios directos (empresa prestadora)
  EPEC: 'SERVICIO',
  CLARO: 'SERVICIO',
  UOCRA: 'SERVICIO',
  IERIC: 'SERVICIO',
  MUNICIPALIDAD: 'SERVICIO',
  MONOTRIBUTO: 'SERVICIO',
  RENTAS: 'SERVICIO',
  EXPENSAS: 'SERVICIO',
  MEDIFE: 'SERVICIO',
  STARLINK: 'SERVICIO',
  AGUA: 'SERVICIO',
  FLETE: 'SERVICIO',
  MULTA: 'SERVICIO',
  ALQUILER: 'SERVICIO',
  ESCRIBANIA: 'SERVICIO',
  LIBRERIA: 'SERVICIO',
  SEGUROS: 'SERVICIO',
  VIATICOS: 'SERVICIO',
  SUELDO: 'SERVICIO',
  MECANICO: 'SERVICIO',
  // Profesionales (categorías directas con el nombre del profesional)
  NACHO: 'SERVICIO',
  'DANIA SEG&HIG': 'SERVICIO',
  'LOPEZ SEG&HIG': 'SERVICIO',
  'JAVIER SEG&HIG': 'SERVICIO',
  ABOGADOS: 'SERVICIO',
  // Proveedores (nombre directo)
  'ALQUILO TODO': 'PROVEEDOR',
  'CASA SANTOS': 'PROVEEDOR',
  'MADERAS MISIONES': 'PROVEEDOR',
  'PLEGADORA ARGUELLO': 'PROVEEDOR',
  'TODO CONTEINERS': 'PROVEEDOR',
  YPF: 'PROVEEDOR',
  'SOLO GOMAS': 'PROVEEDOR',
  INNOVA: 'PROVEEDOR',
  'CONTE 7': 'PROVEEDOR',
  ECOSAN: 'PROVEEDOR',
  PASCUTTI: 'PROVEEDOR',
  SUMA: 'PROVEEDOR',
  HIEMACAR: 'PROVEEDOR',
  INGEMAR: 'PROVEEDOR',
  MS: 'PROVEEDOR',
  FERRETERIA: 'PROVEEDOR',
  'SIERRA BUENA': 'PROVEEDOR',
  IMPRENTA: 'SERVICIO',
  // Mano de obra: beneficiarios específicos que aparecen como contratistas
  LEO: 'MANO_DE_OBRA',
  JONAS: 'MANO_DE_OBRA',
  PAEZ: 'MANO_DE_OBRA',
  'JHONY MALDONADO': 'MANO_DE_OBRA',
  'DIEGO PINTOR': 'MANO_DE_OBRA',
  SOTELO: 'MANO_DE_OBRA',
  'ARIEL BARRIONUEVO': 'MANO_DE_OBRA',
  IVAN: 'MANO_DE_OBRA',
  MOMO: 'MANO_DE_OBRA',
  'MATIAS OYOLA': 'MANO_DE_OBRA',
  // Mano de obra interna (agrupada)
  EMPLEADOS: 'MANO_DE_OBRA',
  ALBAÑILERIA: 'MANO_DE_OBRA',
  HERREROS: 'MANO_DE_OBRA',
  // Sueldos de la familia Picardi (son empleados internos pero Mateo los
  // trata como SERVICIO-SUELDO, no como MANO_DE_OBRA de obra).
  'ADRIANA PICARDI': 'SERVICIO',
  'DANIEL PICARDI': 'SERVICIO',
  'LUCAS RATALIENDO': 'SERVICIO',
  // General
  'RETIRO DE DUEÑOS': 'GENERAL',
  VARIOS: 'GENERAL',
};

/** Capitalización bonita para mostrar/guardar el nombre. */
function tituloBonito(s: string): string {
  return s
    .toLowerCase()
    .split(' ')
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ')
    .replace(/\bSeg&hig\b/i, 'Seg & Hig')
    .replace(/\bJhony\b/, 'Johnny');
}

/** Corrige typos conocidos antes de cualquier lookup. */
function corregirTypos(s: string): string {
  return s
    .replace(/PROFECIONAL/g, 'PROFESIONAL')
    .replace(/\bJHONY\b/g, 'JOHNNY')
    .replace(/\bMONTIBUTO\b/gi, 'MONOTRIBUTO');
}

/**
 * Decide categoría + beneficiario del movimiento según los 3 campos
 * (tipo, categoria, detalle) de la planilla. Devuelve los nombres
 * normalizados listos para upsert.
 *
 * Reglas (acta 2026-12-17):
 *  - La "categoría" guardada es el nombre directo del servicio/proveedor/
 *    contratista (EPEC, Casa Santos, Leo, etc.).
 *  - El beneficiario se crea sólo cuando tiene sentido identificarlo como
 *    persona (contratista, empleado específico, dueño). Para servicios
 *    puros la categoría alcanza.
 *  - Casos "tipo invertido" (las 5 filas que marcó Marcelo): se detecta
 *    porque detRaw contiene "GASTOS Y SERVICIOS" — se recupera el tipo.
 */
type Resuelto = {
  tipoMov: 'SERVICIO' | 'PROVEEDOR' | 'MANO_DE_OBRA' | 'GENERAL' | 'INDEFINIDO';
  categoriaNombre: string | null;
  beneficiarioNombre: string | null;
  beneficiarioTipo: TipoBeneficiario | null;
};

/**
 * Resoluciones puntuales por línea del CSV (Marcelo 2026-12-17 WhatsApp).
 * Son 10 filas que la planilla no clasificó y Marcelo nos pasó la
 * resolución una por una. Se chequea antes de las reglas generales.
 */
const RESOLUCION_POR_LINEA: Record<number, Resuelto> = {
  // 1, 4, 11 → general (categoría Varios)
  10: { tipoMov: 'GENERAL', categoriaNombre: 'Varios', beneficiarioNombre: null, beneficiarioTipo: null }, // Braian y dario
  772: { tipoMov: 'GENERAL', categoriaNombre: 'Varios', beneficiarioNombre: null, beneficiarioTipo: null }, // Maxi Dabar BsAs
  1719: { tipoMov: 'GENERAL', categoriaNombre: 'Varios', beneficiarioNombre: null, beneficiarioTipo: null }, // Lentes Tuli
  // 2, 6, 12, 15 → gastos y servicios Mecánico
  84: { tipoMov: 'SERVICIO', categoriaNombre: 'Mecanico', beneficiarioNombre: null, beneficiarioTipo: null }, // Repuesto
  1601: { tipoMov: 'SERVICIO', categoriaNombre: 'Mecanico', beneficiarioNombre: null, beneficiarioTipo: null }, // Bateria Camioneta
  1755: { tipoMov: 'SERVICIO', categoriaNombre: 'Mecanico', beneficiarioNombre: null, beneficiarioTipo: null }, // Cubiertas Kangoo
  1787: { tipoMov: 'SERVICIO', categoriaNombre: 'Mecanico', beneficiarioNombre: null, beneficiarioTipo: null }, // Repuestos Suran
  // 3, 7 → retiro dueño Juan Pablo Picardi
  235: {
    tipoMov: 'GENERAL',
    categoriaNombre: 'Retiro de dueños',
    beneficiarioNombre: 'Juan Pablo Picardi',
    beneficiarioTipo: TipoBeneficiario.EMPRESA_PAGADORA,
  }, // Multa Juan pablo
  1618: {
    tipoMov: 'GENERAL',
    categoriaNombre: 'Retiro de dueños',
    beneficiarioNombre: 'Juan Pablo Picardi',
    beneficiarioTipo: TipoBeneficiario.EMPRESA_PAGADORA,
  }, // Juan Pablo Porton
  // 5 → monotributo, Pablo = empleado de Rialto
  1484: {
    tipoMov: 'SERVICIO',
    categoriaNombre: 'Monotributo',
    beneficiarioNombre: 'Pablo (Rialto)',
    beneficiarioTipo: TipoBeneficiario.EMPLEADO,
  }, // Montibuto PAblo
};

function resolverFila(f: Fila): Resuelto {
  // Resolución puntual por línea (Marcelo WhatsApp 2026-12-17).
  if (RESOLUCION_POR_LINEA[f.linea]) return RESOLUCION_POR_LINEA[f.linea];

  const tipoRaw = corregirTypos(f.tipoRaw);
  const catRaw = corregirTypos(f.catRaw);
  const detRaw = corregirTypos(f.detRaw);

  // ---- Caso: fila sin tipo pero con detalle = "GASTOS Y SERVICIOS"
  // Es el "tipo invertido" (5 filas). Rescatar.
  const esTipoInvertido = !tipoRaw && detRaw.includes('GASTOS Y SERVICIOS');
  const tipoEfectivo = esTipoInvertido ? 'GASTOS Y SERVICIOS' : tipoRaw;

  if (!tipoEfectivo) {
    return {
      tipoMov: 'INDEFINIDO',
      categoriaNombre: null,
      beneficiarioNombre: null,
      beneficiarioTipo: null,
    };
  }

  // ---- RETIRO DUEÑOS ----
  if (tipoEfectivo.includes('RETIRO')) {
    return {
      tipoMov: 'GENERAL',
      categoriaNombre: 'Retiro de dueños',
      beneficiarioNombre: detRaw ? tituloBonito(detRaw) : null,
      beneficiarioTipo: detRaw ? TipoBeneficiario.EMPRESA_PAGADORA : null,
    };
  }

  // ---- MANO DE OBRA ----
  if (tipoEfectivo.includes('MANO DE OBRA')) {
    // Si catRaw es un nombre de contratista → categoría=ese nombre + benef=ese nombre (CONTRATISTA)
    // Si catRaw es CONTRATISTA → categoría=detRaw + benef=detRaw (CONTRATISTA)
    // Si catRaw es EMPLEADOS/ALBAÑILERIA/HERREROS → categoría=catRaw + benef="Empleados Cardi (general)"
    if (catRaw === 'CONTRATISTA' || (CAT_TIPO[catRaw] === 'MANO_DE_OBRA' && catRaw !== 'EMPLEADOS' && catRaw !== 'ALBAÑILERIA' && catRaw !== 'HERREROS')) {
      const nombre = detRaw && CAT_TIPO[detRaw] === 'MANO_DE_OBRA' ? detRaw : (catRaw === 'CONTRATISTA' ? detRaw : catRaw);
      const bonito = tituloBonito(nombre);
      return {
        tipoMov: 'MANO_DE_OBRA',
        categoriaNombre: bonito,
        beneficiarioNombre: bonito,
        beneficiarioTipo: TipoBeneficiario.CONTRATISTA,
      };
    }
    // Empleados internos agrupados
    if (['EMPLEADOS', 'ALBAÑILERIA', 'HERREROS'].includes(catRaw)) {
      return {
        tipoMov: 'MANO_DE_OBRA',
        categoriaNombre: tituloBonito(catRaw),
        beneficiarioNombre: 'Empleados Cardi (general)',
        beneficiarioTipo: TipoBeneficiario.EMPLEADO,
      };
    }
    // Sin categoría: se toma el detalle como contratista si es un nombre conocido.
    if (detRaw && CAT_TIPO[detRaw] === 'MANO_DE_OBRA') {
      const bonito = tituloBonito(detRaw);
      return {
        tipoMov: 'MANO_DE_OBRA',
        categoriaNombre: bonito,
        beneficiarioNombre: bonito,
        beneficiarioTipo: TipoBeneficiario.CONTRATISTA,
      };
    }
    // Fallback: genérico
    return {
      tipoMov: 'MANO_DE_OBRA',
      categoriaNombre: 'Empleados',
      beneficiarioNombre: 'Empleados Cardi (general)',
      beneficiarioTipo: TipoBeneficiario.EMPLEADO,
    };
  }

  // ---- MATERIALES / PROVEEDOR ----
  if (tipoEfectivo === 'MATERIALES' || tipoEfectivo === 'PROVEEDOR') {
    // La categoría es el proveedor (del catRaw o detRaw)
    const proveedorRaw = catRaw && CAT_TIPO[catRaw] === 'PROVEEDOR'
      ? catRaw
      : detRaw && CAT_TIPO[detRaw] === 'PROVEEDOR'
      ? detRaw
      : catRaw || detRaw;
    const bonito = tituloBonito(proveedorRaw);
    return {
      tipoMov: 'PROVEEDOR',
      categoriaNombre: bonito,
      beneficiarioNombre: bonito,
      beneficiarioTipo: TipoBeneficiario.PROVEEDOR,
    };
  }

  // ---- GASTOS Y SERVICIOS ----
  if (tipoEfectivo.includes('GASTOS Y SERVICIOS') || tipoEfectivo === 'SERVICIO') {
    // Nombres de personas/entidades identificables como beneficiario.
    const esPersonaProfesional = (n: string) =>
      n === 'NACHO' || n.includes('SEG&HIG') || n === 'ABOGADOS';
    const esPersonaEmpleado = (n: string) =>
      n.includes('PICARDI') || n === 'LUCAS RATALIENDO';
    const esProveedorEnLista = (n: string) =>
      CAT_TIPO[n] === 'PROVEEDOR';
    const esContratistaEnLista = (n: string) =>
      CAT_TIPO[n] === 'MANO_DE_OBRA' && !['EMPLEADOS', 'ALBAÑILERIA', 'HERREROS'].includes(n);
    const esServicioPublico = (n: string) =>
      ['EPEC','CLARO','UOCRA','IERIC','MUNICIPALIDAD','MONOTRIBUTO','RENTAS','EXPENSAS','MEDIFE','STARLINK','AGUA'].includes(n);
    const esServicioGenerico = (n: string) =>
      ['FLETE','VIATICOS','SUELDO','SEGUROS','ALQUILER','MULTA','ESCRIBANIA','LIBRERIA','MECANICO','IMPRENTA','VARIOS','PROFESIONAL','IMPUESTOS','AGUINALDO','CAJAS NAVIDEÑAS','ACUERDOS','FERRETERIA','ASADO'].includes(n);

    // Regla A: si catRaw es un PROVEEDOR conocido → el movimiento es PROVEEDOR
    // (no SERVICIO), unifica con los otros proveedores.
    if (catRaw && esProveedorEnLista(catRaw)) {
      const bonito = tituloBonito(catRaw);
      return {
        tipoMov: 'PROVEEDOR',
        categoriaNombre: bonito,
        beneficiarioNombre: bonito,
        beneficiarioTipo: TipoBeneficiario.PROVEEDOR,
      };
    }

    // Regla B: si catRaw es un nombre de contratista (PAEZ, LEO…) y detRaw es
    // un servicio genérico (VIATICOS, FLETE…) → categoría=detRaw, benef=catRaw.
    if (catRaw && esContratistaEnLista(catRaw) && detRaw && esServicioGenerico(detRaw)) {
      const bonitoCat = tituloBonito(detRaw);
      const bonitoBenef = tituloBonito(catRaw);
      return {
        tipoMov: 'SERVICIO',
        categoriaNombre: bonitoCat,
        beneficiarioNombre: bonitoBenef,
        beneficiarioTipo: TipoBeneficiario.CONTRATISTA,
      };
    }

    // Regla C: catRaw es un nombre de persona (empleado/profesional) → benef=catRaw.
    if (catRaw && (esPersonaEmpleado(catRaw) || esPersonaProfesional(catRaw))) {
      const bonito = tituloBonito(catRaw);
      return {
        tipoMov: 'SERVICIO',
        categoriaNombre: bonito,
        beneficiarioNombre: bonito,
        beneficiarioTipo: esPersonaEmpleado(catRaw)
          ? TipoBeneficiario.EMPLEADO
          : TipoBeneficiario.PROFESIONAL,
      };
    }

    // Regla D: categoría genérica + detRaw como beneficiario si corresponde.
    //   ej: cat=SUELDO det=ADRIANA PICARDI → cat=Sueldo, benef=Adriana Picardi.
    //   ej: cat=VIATICOS det=JUAN PABLO PICARDI → cat=Viáticos, benef=Juan Pablo.
    //   ej: cat=PROFESIONAL det=NACHO → cat=Profesional, benef=Nacho.
    //   ej: cat=IMPUESTOS det=EPEC → cat=Impuestos, benef=EPEC (tipo OTRO).
    if (catRaw && esServicioGenerico(catRaw)) {
      const bonitoCat = tituloBonito(catRaw);
      if (detRaw) {
        const bonitoBenef = tituloBonito(detRaw);
        const benefTipo: TipoBeneficiario | null = esPersonaEmpleado(detRaw)
          ? TipoBeneficiario.EMPLEADO
          : esPersonaProfesional(detRaw)
          ? TipoBeneficiario.PROFESIONAL
          : esContratistaEnLista(detRaw)
          ? TipoBeneficiario.CONTRATISTA
          : esServicioPublico(detRaw)
          ? TipoBeneficiario.OTRO
          : null;
        return {
          tipoMov: 'SERVICIO',
          categoriaNombre: bonitoCat,
          beneficiarioNombre: benefTipo ? bonitoBenef : null,
          beneficiarioTipo: benefTipo,
        };
      }
      return {
        tipoMov: 'SERVICIO',
        categoriaNombre: bonitoCat,
        beneficiarioNombre: null,
        beneficiarioTipo: null,
      };
    }

    // Regla E: catRaw es un servicio público directo (EPEC, UOCRA…) y detRaw
    // está vacío o es ruido ("PROVEEDOR" genérico).
    if (catRaw && esServicioPublico(catRaw)) {
      const bonito = tituloBonito(catRaw);
      return {
        tipoMov: 'SERVICIO',
        categoriaNombre: bonito,
        beneficiarioNombre: bonito,
        beneficiarioTipo: TipoBeneficiario.OTRO,
      };
    }

    // Regla F: catRaw vacío, buscar en detRaw.
    if (!catRaw && detRaw) {
      if (esServicioGenerico(detRaw) || esServicioPublico(detRaw)) {
        const bonito = tituloBonito(detRaw);
        return {
          tipoMov: 'SERVICIO',
          categoriaNombre: bonito,
          beneficiarioNombre: esServicioPublico(detRaw) ? bonito : null,
          beneficiarioTipo: esServicioPublico(detRaw) ? TipoBeneficiario.OTRO : null,
        };
      }
    }

    // Fallback: Varios + descripción tiene la info real.
    return {
      tipoMov: 'SERVICIO',
      categoriaNombre: 'Varios',
      beneficiarioNombre: null,
      beneficiarioTipo: null,
    };
  }

  return {
    tipoMov: 'INDEFINIDO',
    categoriaNombre: null,
    beneficiarioNombre: null,
    beneficiarioTipo: null,
  };
}

// ============================================================================
// REPORT (--report): analiza el CSV sin tocar DB
// ============================================================================

function reportar(filas: Fila[]) {
  console.log(`\n=== REPORT: ${filas.length} filas reales ===\n`);

  const porTipo: Record<string, number> = {};
  const obras = new Set<string>();
  const cats = new Set<string>();
  const benes = new Map<string, TipoBeneficiario>();
  const indefinidas: Fila[] = [];
  let totalARS = 0;

  for (const f of filas) {
    totalARS += f.montoARS;
    const r = resolverFila(f);
    porTipo[r.tipoMov] = (porTipo[r.tipoMov] ?? 0) + 1;
    obras.add(normalizarObra(f.obraRaw));
    if (r.categoriaNombre) cats.add(`[${r.tipoMov}] ${r.categoriaNombre}`);
    if (r.beneficiarioNombre && r.beneficiarioTipo) {
      benes.set(r.beneficiarioNombre, r.beneficiarioTipo);
    }
    if (r.tipoMov === 'INDEFINIDO') indefinidas.push(f);
  }

  console.log('Totales por tipo de movimiento:');
  for (const [t, c] of Object.entries(porTipo).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${t.padEnd(14)} ${c}`);
  }
  console.log(`\nMonto total ARS: $${totalARS.toLocaleString('es-AR')}`);
  console.log(`\nObras únicas (${obras.size}):`);
  for (const o of [...obras].sort()) console.log(`  · ${o}`);
  console.log(`\nCategorías a asegurar (${cats.size}):`);
  for (const c of [...cats].sort()) console.log(`  · ${c}`);
  console.log(`\nBeneficiarios a asegurar (${benes.size}):`);
  for (const [n, t] of [...benes.entries()].sort()) {
    console.log(`  · ${n.padEnd(35)} [${t}]`);
  }
  if (indefinidas.length > 0) {
    console.log(`\n⚠ FILAS INDEFINIDAS (${indefinidas.length}) — requieren aclaración:`);
    for (const f of indefinidas) {
      console.log(
        `  línea ${f.linea}: ${f.fecha} · ${f.obraRaw.padEnd(20)} · ${f.descripcion.slice(0, 35).padEnd(35)} · $${f.montoARS.toLocaleString('es-AR')}`,
      );
    }
  } else {
    console.log('\n✓ No quedan filas indefinidas.');
  }
}

// ============================================================================
// EXECUTE (--execute) / DRY-RUN (--dry-run): toca DB
// ============================================================================

async function upsertObras(filas: Fila[], dryRun: boolean) {
  const nombres = new Set<string>();
  for (const f of filas) nombres.add(normalizarObra(f.obraRaw));

  const existentes = await prisma.obra.findMany({
    where: { nombre: { in: [...nombres] } },
    select: { id: true, nombre: true },
  });
  const existentesMap = new Map(existentes.map((o) => [o.nombre, o.id]));
  const faltantes = [...nombres].filter((n) => !existentesMap.has(n));

  console.log(`\n[Obras] existentes ${existentes.length}, faltantes ${faltantes.length}`);
  for (const nombre of faltantes) {
    const spec = OBRAS_A_CREAR.find((o) => o.nombre === nombre);
    const activo = spec?.activo ?? true;
    // "General" es la obra tipo GENERAL (gastos de empresa); el resto son OBRA.
    const tipoObra: 'OBRA' | 'GENERAL' = nombre === 'General' ? 'GENERAL' : 'OBRA';
    console.log(`  + crear "${nombre}" (${tipoObra}, ${activo ? 'activa' : 'inactiva'})`);
    if (!dryRun) {
      const creada = await prisma.obra.create({
        data: { nombre, tipo: tipoObra, estado: 'ACTIVA', activo },
        select: { id: true, nombre: true },
      });
      existentesMap.set(creada.nombre, creada.id);
    } else {
      // Simular ID para que el dry-run cuente los movimientos correctamente.
      existentesMap.set(nombre, `DRY:${nombre}`);
    }
  }
  return existentesMap;
}

async function upsertCategorias(filas: Fila[], dryRun: boolean) {
  const porNombre = new Map<string, { tipoMov: Resuelto['tipoMov'] }>();
  for (const f of filas) {
    const r = resolverFila(f);
    if (r.categoriaNombre && r.tipoMov !== 'INDEFINIDO') {
      porNombre.set(r.categoriaNombre, { tipoMov: r.tipoMov });
    }
  }

  const existentes = await prisma.categoriaGasto.findMany({
    where: { nombre: { in: [...porNombre.keys()] } },
    select: { id: true, nombre: true },
  });
  const existentesMap = new Map(existentes.map((c) => [c.nombre, c.id]));
  const faltantes = [...porNombre.entries()].filter(([n]) => !existentesMap.has(n));

  console.log(`\n[Categorías] existentes ${existentes.length}, faltantes ${faltantes.length}`);
  for (const [nombre, info] of faltantes) {
    const tipoCat = info.tipoMov === 'MANO_DE_OBRA'
      ? 'MANO_DE_OBRA'
      : info.tipoMov === 'PROVEEDOR' ? 'PROVEEDOR'
      : info.tipoMov === 'GENERAL' ? 'GENERAL'
      : 'SERVICIO';
    const codigo = nombre
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 50);
    console.log(`  + crear "${nombre}" [${tipoCat}] codigo=${codigo}`);
    if (!dryRun) {
      // Si el código ya existe por otra causa, incrementar sufijo.
      let cod = codigo, n = 1;
      while (await prisma.categoriaGasto.findUnique({ where: { codigo: cod }, select: { id: true } })) {
        n++;
        const sfx = `_${n}`;
        cod = codigo.slice(0, 50 - sfx.length) + sfx;
      }
      const creada = await prisma.categoriaGasto.create({
        data: { codigo: cod, nombre, tipo: tipoCat as 'SERVICIO' | 'PROVEEDOR' | 'MANO_DE_OBRA' | 'GENERAL' },
        select: { id: true, nombre: true },
      });
      existentesMap.set(creada.nombre, creada.id);
    } else {
      existentesMap.set(nombre, `DRY:${nombre}`);
    }
  }
  return existentesMap;
}

async function upsertBeneficiarios(filas: Fila[], dryRun: boolean) {
  const porNombre = new Map<string, TipoBeneficiario>();
  for (const f of filas) {
    const r = resolverFila(f);
    if (r.beneficiarioNombre && r.beneficiarioTipo) {
      porNombre.set(r.beneficiarioNombre, r.beneficiarioTipo);
    }
  }

  const existentes = await prisma.beneficiario.findMany({
    where: { nombre: { in: [...porNombre.keys()] } },
    select: { id: true, nombre: true, tipo: true },
  });
  const existentesMap = new Map(existentes.map((b) => [b.nombre, b.id]));
  const faltantes = [...porNombre.entries()].filter(([n]) => !existentesMap.has(n));

  console.log(`\n[Beneficiarios] existentes ${existentes.length}, faltantes ${faltantes.length}`);
  for (const [nombre, tipo] of faltantes) {
    console.log(`  + crear "${nombre}" [${tipo}]`);
    if (!dryRun) {
      const creado = await prisma.beneficiario.create({
        data: { nombre, tipo, activo: true },
        select: { id: true, nombre: true },
      });
      existentesMap.set(creado.nombre, creado.id);
    } else {
      existentesMap.set(nombre, `DRY:${nombre}`);
    }
  }
  return existentesMap;
}

async function obtenerCajaEfectivo(): Promise<string> {
  const caja = await prisma.caja.findFirst({
    where: { nombre: { contains: 'Efectivo', mode: 'insensitive' }, moneda: 'ARS', activo: true },
    select: { id: true, nombre: true },
  });
  if (!caja) {
    throw new Error('No encontré una "Caja Efectivo" activa en ARS. Creala desde la UI antes de correr el import.');
  }
  return caja.id;
}

async function importarMovimientos(
  filas: Fila[],
  obras: Map<string, string>,
  cats: Map<string, string>,
  benes: Map<string, string>,
  cajaId: string,
  dryRun: boolean,
) {
  let creados = 0;
  let saltados = 0;
  let totalARS = 0;

  // Grupo único para toda la migración (así se pueden anular en lote).
  const grupoId = crypto.randomUUID();

  for (const f of filas) {
    const fecha = parseFecha(f.fecha);
    if (!fecha) {
      saltados++;
      continue;
    }
    const obraId = obras.get(normalizarObra(f.obraRaw));
    if (!obraId) {
      saltados++;
      continue;
    }
    const r = resolverFila(f);
    if (r.tipoMov === 'INDEFINIDO') {
      saltados++;
      continue;
    }
    const categoriaId = r.categoriaNombre ? cats.get(r.categoriaNombre) : null;
    const beneficiarioId = r.beneficiarioNombre ? benes.get(r.beneficiarioNombre) : null;
    const cotizacion = f.cotizacion > 0 ? f.cotizacion : 1;
    const montoUsd = Math.round((f.montoARS / cotizacion) * 100) / 100;

    totalARS += f.montoARS;

    if (!dryRun) {
      await prisma.movimiento.create({
        data: {
          tipo: 'EGRESO',
          fecha,
          cajaId,
          moneda: 'ARS',
          monto: new Prisma.Decimal(f.montoARS.toFixed(2)),
          medioPago: 'EFECTIVO',
          descripcion: f.descripcion,
          cotizacion: new Prisma.Decimal(cotizacion.toFixed(4)),
          cotizacionTipo: 'MANUAL',
          montoArs: new Prisma.Decimal(f.montoARS.toFixed(2)),
          montoUsd: new Prisma.Decimal(montoUsd.toFixed(2)),
          categoriaId,
          beneficiarioId,
          grupoId,
          origen: 'MIGRACION',
          origenId: `gastos-2026#${f.linea}`,
          estado: 'CONFIRMADO',
          imputaciones: {
            create: [{ obraId, monto: new Prisma.Decimal(f.montoARS.toFixed(2)), porcentaje: new Prisma.Decimal('100.0000') }],
          },
        },
      });
    }
    creados++;
  }
  console.log(`\n[Movimientos] ${creados} creados · ${saltados} saltados · total $${totalARS.toLocaleString('es-AR')}`);
  console.log(`[Movimientos] grupo id: ${grupoId}`);
  return { creados, saltados, totalARS, grupoId };
}

// ============================================================================
// MAIN
// ============================================================================

async function main() {
  const args = process.argv.slice(2);
  const report = args.includes('--report');
  const dryRun = args.includes('--dry-run');
  const execute = args.includes('--execute');
  if (!report && !dryRun && !execute) {
    console.log('Uso: --report | --dry-run | --execute');
    console.log('  --report   solo lee CSV (sin tocar DB)');
    console.log('  --dry-run  lee DB y simula los upsert sin escribir');
    console.log('  --execute  escribe en la DB');
    process.exit(1);
  }

  const filas = leerCsv();
  console.log(`CSV: ${CSV_PATH}`);
  console.log(`Filas leídas: ${filas.length}`);

  if (report) {
    reportar(filas);
    return;
  }

  // dryRun o execute
  const obras = await upsertObras(filas, dryRun);
  const cats = await upsertCategorias(filas, dryRun);
  const benes = await upsertBeneficiarios(filas, dryRun);
  const cajaId = await obtenerCajaEfectivo();
  console.log(`\n[Caja] usando caja efectivo id=${cajaId}`);
  const res = await importarMovimientos(filas, obras, cats, benes, cajaId, dryRun);
  console.log(dryRun ? `\nDRY-RUN completo. Nada escrito.` : `\n✓ IMPORT COMPLETO.`);
  console.log(`  Total ARS: $${res.totalARS.toLocaleString('es-AR')}`);
  console.log(`  Movimientos: ${res.creados} (saltados: ${res.saltados})`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
