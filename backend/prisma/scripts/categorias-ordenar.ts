/**
 * Ordena y expande el catálogo de categorías + re-categoriza movimientos
 * ya cargados según diccionario de descripciones.
 *
 * Pedido Dani 27/11. Base: análisis de los 221 movimientos importados
 * (oct-nov 2026). Hoy hay categorías basura (duplicados, códigos sueltos)
 * y 30 movimientos sin categoría. Este script:
 *
 * 1. Borra categorías basura (sin uso + duplicados case-insensitive).
 * 2. Upserta el catálogo nuevo ordenado por sección (idempotente por código).
 * 3. Reasigna movimientos con descripción que matchee reglas inline.
 *
 * Uso:
 *   # Dry-run (no escribe, solo reporte):
 *   pnpm --filter @cardi/backend exec ts-node \
 *     prisma/scripts/categorias-ordenar.ts --dry-run
 *
 *   # Aplicar en DB:
 *   pnpm --filter @cardi/backend exec ts-node \
 *     prisma/scripts/categorias-ordenar.ts
 */
import { PrismaClient, TipoCategoria } from '@prisma/client';

const DRY_RUN = process.argv.includes('--dry-run');

// ============================================================
// Catálogo propuesto (orden determina orden de aparición en UI)
// ============================================================

type Cat = {
  codigo: string;
  nombre: string;
  tipo: TipoCategoria;
  vinculadaVehiculo?: boolean;
  orden: number;
};

const CATALOGO: Cat[] = [
  // --- Empleados ---
  { codigo: 'JORN', nombre: 'Jornales', tipo: 'MANO_DE_OBRA', orden: 10 },
  { codigo: 'VIAT', nombre: 'Viáticos', tipo: 'MANO_DE_OBRA', orden: 11 },
  { codigo: 'PREST_EMP', nombre: 'Préstamos a empleados', tipo: 'MANO_DE_OBRA', orden: 12 },
  { codigo: 'LIQ_EMP', nombre: 'Liquidación empleado', tipo: 'MANO_DE_OBRA', orden: 13 },
  { codigo: 'VAC', nombre: 'Vacaciones', tipo: 'MANO_DE_OBRA', orden: 14 },
  { codigo: 'AGUIN', nombre: 'Aguinaldo', tipo: 'MANO_DE_OBRA', orden: 15 },

  // --- Aportes sindicales / seguros empleado ---
  { codigo: 'UOCRA', nombre: 'UOCRA', tipo: 'SERVICIO', orden: 20 },
  { codigo: 'IERIC', nombre: 'IERIC', tipo: 'SERVICIO', orden: 21 },
  { codigo: 'ART', nombre: 'ART', tipo: 'SERVICIO', orden: 22 },
  { codigo: 'OBRA_SOC', nombre: 'Obra social empleados', tipo: 'SERVICIO', orden: 23 },

  // --- Contratistas / mano de obra tercerizada ---
  { codigo: 'CONTR', nombre: 'Contratistas', tipo: 'PROVEEDOR', orden: 30 },
  { codigo: 'ELECTR', nombre: 'Electricidad (contratista)', tipo: 'PROVEEDOR', orden: 31 },

  // --- Proveedores / materiales ---
  { codigo: 'MAT', nombre: 'Materiales', tipo: 'PROVEEDOR', orden: 40 },
  { codigo: 'FLETE', nombre: 'Fletes', tipo: 'PROVEEDOR', orden: 41 },
  { codigo: 'HERR', nombre: 'Herramientas', tipo: 'PROVEEDOR', orden: 42 },
  { codigo: 'PAGO_PROV', nombre: 'Pago a proveedor', tipo: 'PROVEEDOR', orden: 49 },

  // --- Servicios fijos ---
  { codigo: 'EPEC', nombre: 'EPEC', tipo: 'SERVICIO', orden: 50 },
  { codigo: 'AGUA', nombre: 'Agua', tipo: 'SERVICIO', orden: 51 },
  { codigo: 'GAS', nombre: 'Gas', tipo: 'SERVICIO', orden: 52 },
  { codigo: 'INT', nombre: 'Internet', tipo: 'SERVICIO', orden: 53 },
  { codigo: 'TEL', nombre: 'Telefonía', tipo: 'SERVICIO', orden: 54 },
  { codigo: 'ALQ', nombre: 'Alquileres', tipo: 'SERVICIO', orden: 55 },

  // --- Impuestos ---
  { codigo: 'IMP', nombre: 'Impuestos (otros)', tipo: 'SERVICIO', orden: 60 },
  { codigo: 'MONOT', nombre: 'Monotributo', tipo: 'SERVICIO', orden: 61 },
  { codigo: 'RENT_IIBB', nombre: 'Rentas – IIBB', tipo: 'SERVICIO', orden: 62 },
  { codigo: 'MUNIC', nombre: 'Municipalidad', tipo: 'SERVICIO', orden: 63 },
  { codigo: 'SUSS_931', nombre: '931 (SUSS)', tipo: 'SERVICIO', orden: 64 },

  // --- Profesionales ---
  { codigo: 'PROF', nombre: 'Profesionales (otros)', tipo: 'PROVEEDOR', orden: 70 },
  { codigo: 'ABOG', nombre: 'Abogado', tipo: 'PROVEEDOR', orden: 71 },
  { codigo: 'ESCR', nombre: 'Escribanía', tipo: 'PROVEEDOR', orden: 72 },
  { codigo: 'SEG_HIG', nombre: 'Seguridad e Higiene', tipo: 'PROVEEDOR', orden: 73 },
  { codigo: 'SALUD', nombre: 'Salud / Médico', tipo: 'PROVEEDOR', orden: 74 },

  // --- Vehículos ---
  { codigo: 'COMB', nombre: 'Combustible', tipo: 'SERVICIO', vinculadaVehiculo: true, orden: 80 },
  { codigo: 'SEGUROS', nombre: 'Seguros (vehículos)', tipo: 'SERVICIO', vinculadaVehiculo: true, orden: 81 },
  { codigo: 'PATENTES', nombre: 'Patentes', tipo: 'SERVICIO', vinculadaVehiculo: true, orden: 82 },
  { codigo: 'MEC', nombre: 'Mecánica / Reparación', tipo: 'SERVICIO', vinculadaVehiculo: true, orden: 83 },
  { codigo: 'RENT_AUTO', nombre: 'Rentas automotor', tipo: 'SERVICIO', vinculadaVehiculo: true, orden: 84 },

  // --- General ---
  { codigo: 'GRAL', nombre: 'Gastos generales', tipo: 'GENERAL', orden: 90 },
  { codigo: 'RET', nombre: 'Retiros de dueños', tipo: 'GENERAL', orden: 91 },
  { codigo: 'LIB', nombre: 'Librería / Oficina', tipo: 'GENERAL', orden: 92 },
];

// Códigos que vamos a ELIMINAR si existen (basura, duplicados, errores).
// Solo se borran si no tienen uso (ningún movimiento asociado); si tienen,
// el script los deja y avisa para resolver a mano.
const CODIGOS_A_LIMPIAR = ['1', '112', 'uocra', 'epec', 'PROVEEDOR'];

// ============================================================
// Reglas de re-categorización por descripción (contains, case-insensitive).
// Primera regla que matchee gana. Aplica a TODOS los movimientos (con o sin
// categoría previa).
// ============================================================

type Regla = { match: string[]; codigo: string };

const REGLAS: Regla[] = [
  // Salud / médico → movs clínicos van a SALUD (incluyen estudios de Mami,
  // operación de Mami, Medife, "estudio 1/2"). Orden: va PRIMERO para que
  // "estudios mami" gane sobre "mami" (que va a CONTR).
  { match: ['estudios mami', 'operacion mami', 'medife', 'estudio 1', 'estudio 2', 'estudio'], codigo: 'SALUD' },
  // "Mami" solo (sin estudios/operacion) = pago a Adriana Picardi contratista
  { match: ['mami'], codigo: 'CONTR' },
  // Herramientas
  { match: ['maquina', 'máquina', 'herramienta'], codigo: 'HERR' },
  // EPEC — todo lo que diga epec va acá
  { match: ['epec'], codigo: 'EPEC' },
  // UOCRA / IERIC
  { match: ['uocra'], codigo: 'UOCRA' },
  { match: ['ieric'], codigo: 'IERIC' },
  // Monotributo
  { match: ['monotributo', 'montibuto'], codigo: 'MONOT' },
  // Seguros (sin "mami" ni empleado) → vehículo
  { match: ['seguros'], codigo: 'SEGUROS' },
  // Internet
  { match: ['starlink', 'sterlink'], codigo: 'INT' },
  // Telefonía
  { match: ['claro'], codigo: 'TEL' },
  // Alquileres
  { match: ['alquiler', 'alquilo todo'], codigo: 'ALQ' },
  // Combustible
  { match: ['ypf', 'combustible', 'nafta', 'gasoil'], codigo: 'COMB' },
  // Fletes
  { match: ['flete', 'ruben flete', 'camion'], codigo: 'FLETE' },
  // Escribanía / abogados
  { match: ['escribania', 'escribanía'], codigo: 'ESCR' },
  { match: ['abogado', 'tasa abogados'], codigo: 'ABOG' },
  // Seguridad e higiene
  { match: ['javi seg', 'seg&hig', 'seguridad e higiene'], codigo: 'SEG_HIG' },
  // Vehículos
  { match: ['bateria camioneta', 'mecánica', 'mecanica', 'patente'], codigo: 'MEC' },
  // Librería
  { match: ['libreria', 'librería', 'papelería', 'papeleria'], codigo: 'LIB' },
  // Municipalidad
  { match: ['muni inspeccion', 'municipalidad'], codigo: 'MUNIC' },
  // Materiales genéricos (proveedores)
  { match: ['casa santos', 'casa siquiman', 'pintecor', 'sanifer', 'proelctrik', 'prolectrik', 'fadepa', 'innova', 'conte 7', 'sierra buena', 'eco san', 'material adrian', 'reggio'], codigo: 'MAT' },
  // Jhony/Jony electricistas
  { match: ['jhony', 'jony'], codigo: 'ELECTR' },
  // Albañilería / plomería / herreros / jornales genéricos → JORN
  { match: ['albañileria', 'albañilería', 'plomeria', 'plomería', 'herreros'], codigo: 'CONTR' },
  { match: ['jornales', 'leo jornales', 'paez jornales'], codigo: 'JORN' },
  // Viáticos
  { match: ['viatico', 'viático', 'viaticos', 'viáticos', 'juampy viaticos'], codigo: 'VIAT' },
  // Retiros (dueños)
  { match: ['cardi'], codigo: 'RET' },
];

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function resolverCategoria(descripcion: string): string | null {
  const n = norm(descripcion);
  for (const r of REGLAS) {
    if (r.match.some((m) => n.includes(m))) return r.codigo;
  }
  return null;
}

// ============================================================
// Main
// ============================================================

async function main() {
  const prisma = new PrismaClient();
  console.log(`[cats] Modo: ${DRY_RUN ? 'DRY-RUN (no escribe)' : 'ESCRITURA EN DB'}`);

  try {
    // ---- 1. Detectar basura ----
    const existentes = await prisma.categoriaGasto.findMany({
      include: { _count: { select: { movimientos: true } } },
    });
    console.log(`\n--- CATEGORÍAS ACTUALES: ${existentes.length} ---`);

    const aBorrar: typeof existentes = [];
    for (const c of existentes) {
      const esBasura =
        CODIGOS_A_LIMPIAR.includes(c.codigo) ||
        // Duplicados case-insensitive del catálogo nuevo: si el código
        // existe con otro case en el catálogo, se borra la vieja.
        CATALOGO.some(
          (n) => n.codigo.toUpperCase() === c.codigo.toUpperCase() && n.codigo !== c.codigo,
        );
      if (esBasura) {
        if (c._count.movimientos > 0) {
          console.log(`  [SKIP borrar] "${c.codigo}" tiene ${c._count.movimientos} movs — se reasignarán`);
        } else {
          aBorrar.push(c);
        }
      }
    }
    console.log(`  Van a eliminarse: ${aBorrar.length} (${aBorrar.map((c) => c.codigo).join(', ')})`);

    // ---- 2. Upsert catálogo nuevo ----
    console.log(`\n--- UPSERT CATÁLOGO: ${CATALOGO.length} categorías ---`);
    for (const c of CATALOGO) {
      const prev = existentes.find((e) => e.codigo === c.codigo);
      const accion = prev ? 'UPDATE' : 'CREATE';
      console.log(`  [${accion}] ${c.codigo.padEnd(12)} ${c.nombre.padEnd(30)} [${c.tipo}]${c.vinculadaVehiculo ? ' 🚗' : ''}`);
    }

    // ---- 3. Reasignar movimientos ----
    const movs = await prisma.movimiento.findMany({
      where: { origen: 'MIGRACION' },
      select: { id: true, descripcion: true, categoriaId: true },
    });
    console.log(`\n--- REASIGNACIÓN DE ${movs.length} MOVIMIENTOS ---`);

    // Map codigo → nuevo id (necesario después de upsert)
    const codigoAId = new Map<string, string>();
    for (const c of CATALOGO) {
      const prev = existentes.find((e) => e.codigo === c.codigo);
      if (prev) codigoAId.set(c.codigo, prev.id);
    }

    let cambios = 0;
    const stats = new Map<string, number>();
    for (const m of movs) {
      if (!m.descripcion) continue;
      const nuevo = resolverCategoria(m.descripcion);
      if (!nuevo) continue;
      const nuevoId = codigoAId.get(nuevo);
      if (!nuevoId) {
        // Es una categoría nueva (que va a crearse en el upsert). La resolvemos
        // después del upsert.
        continue;
      }
      if (m.categoriaId !== nuevoId) {
        cambios++;
        stats.set(nuevo, (stats.get(nuevo) ?? 0) + 1);
      }
    }
    console.log(`  Cambios detectados en movs ya categorizados: ${cambios}`);
    console.log(`  (los movs con categoría nueva se procesarán después del upsert)`);
    for (const [cod, n] of stats) {
      console.log(`    → ${cod}: ${n}`);
    }

    if (DRY_RUN) {
      console.log('\n[cats] Dry-run completado. Corré sin --dry-run para aplicar.');
      return;
    }

    // ---- APLICAR ----
    console.log('\n[cats] APLICANDO CAMBIOS...');

    // 1. Upsert catálogo
    for (const c of CATALOGO) {
      await prisma.categoriaGasto.upsert({
        where: { codigo: c.codigo },
        create: {
          codigo: c.codigo,
          nombre: c.nombre,
          tipo: c.tipo,
          orden: c.orden,
          vinculadaVehiculo: c.vinculadaVehiculo ?? false,
          activo: true,
        },
        update: {
          nombre: c.nombre,
          tipo: c.tipo,
          orden: c.orden,
          vinculadaVehiculo: c.vinculadaVehiculo ?? false,
        },
      });
    }

    // 2. Re-fetch del catálogo final para tener los IDs
    const finalCats = await prisma.categoriaGasto.findMany();
    const codigoAIdFinal = new Map(finalCats.map((c) => [c.codigo, c.id]));

    // 3. Reasignar movimientos (ahora SÍ con todos los IDs disponibles)
    let aplicados = 0;
    for (const m of movs) {
      if (!m.descripcion) continue;
      const cod = resolverCategoria(m.descripcion);
      if (!cod) continue;
      const nuevoId = codigoAIdFinal.get(cod);
      if (!nuevoId || m.categoriaId === nuevoId) continue;
      await prisma.movimiento.update({
        where: { id: m.id },
        data: { categoriaId: nuevoId },
      });
      aplicados++;
    }
    console.log(`  Reasignados: ${aplicados} movimientos`);

    // 4. Borrar basura (solo las que no tienen uso después del update)
    const basuraActual = await prisma.categoriaGasto.findMany({
      where: {
        OR: [
          { codigo: { in: CODIGOS_A_LIMPIAR } },
          { AND: [{ codigo: { not: 'EPEC' } }, { codigo: { equals: 'epec', mode: 'insensitive' } }] },
        ],
      },
      include: { _count: { select: { movimientos: true } } },
    });
    let borradas = 0;
    for (const c of basuraActual) {
      if (c._count.movimientos === 0) {
        await prisma.categoriaGasto.delete({ where: { id: c.id } });
        borradas++;
        console.log(`  Borrada: ${c.codigo} "${c.nombre}"`);
      } else {
        console.log(`  SKIP borrar: ${c.codigo} "${c.nombre}" (quedaron ${c._count.movimientos} movs)`);
      }
    }
    console.log(`  Eliminadas: ${borradas}`);

    console.log(`\n[cats] LISTO. ${CATALOGO.length} categorías ordenadas · ${aplicados} movs reasignados · ${borradas} basuras eliminadas.`);
  } finally {
    await prisma.$disconnect();
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('\n[cats] Error:', err);
    process.exit(1);
  });
