/**
 * Script CLI: recalcula `valorHoraExtra = jornal/8` en los legajos, categorías
 * e historiales ya cargados, que venían con la fórmula vieja (×1,5). Además
 * imprime un reporte de `LiquidacionItem` en los que el valor guardado no
 * coincide con el jornal/8 del ítem — esas liquidaciones se dejan intactas y
 * Dani decide cuáles rehacer.
 *
 * Ver "A1" del acta docs/reunion-dani-2026-12-10.md.
 *
 * Uso:
 *   pnpm --filter backend tsx prisma/scripts/recalcular-hora-extra.ts
 *   pnpm --filter backend tsx prisma/scripts/recalcular-hora-extra.ts --dry-run
 */

import { PrismaClient, Prisma } from '@prisma/client';
import { calcularValorHoraExtra } from '@cardi/shared';

const prisma = new PrismaClient();
const dryRun = process.argv.includes('--dry-run');

function derive(jornal: Prisma.Decimal | null | undefined): Prisma.Decimal | null {
  if (!jornal) return null;
  const d = calcularValorHoraExtra(jornal.toString());
  return d ? new Prisma.Decimal(d.toFixed(2)) : null;
}

function iguales(a: Prisma.Decimal | null, b: Prisma.Decimal | null): boolean {
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  return new Prisma.Decimal(a).equals(new Prisma.Decimal(b));
}

async function recalcCategorias() {
  const todas = await prisma.categoriaEmpleado.findMany({
    select: { id: true, codigo: true, nombre: true, jornal: true, valorHoraExtra: true },
  });
  let tocadas = 0;
  for (const c of todas) {
    const esperado = derive(c.jornal);
    if (iguales(c.valorHoraExtra, esperado)) continue;
    console.log(
      `  · ${c.codigo.padEnd(10)} ${c.nombre.padEnd(25)} · ${c.valorHoraExtra ?? '—'} → ${esperado ?? '—'}`,
    );
    if (!dryRun) {
      await prisma.categoriaEmpleado.update({
        where: { id: c.id },
        data: { valorHoraExtra: esperado },
      });
    }
    tocadas++;
  }
  console.log(`  Categorías actualizadas: ${tocadas}/${todas.length}`);
  return tocadas;
}

async function recalcLegajos() {
  const todos = await prisma.empleadoLegajo.findMany({
    select: {
      id: true,
      jornal: true,
      valorHoraExtra: true,
      beneficiario: { select: { nombre: true } },
    },
  });
  let tocados = 0;
  for (const l of todos) {
    const esperado = derive(l.jornal);
    if (iguales(l.valorHoraExtra, esperado)) continue;
    console.log(
      `  · ${l.beneficiario.nombre.padEnd(30)} · ${l.valorHoraExtra ?? '—'} → ${esperado ?? '—'}`,
    );
    if (!dryRun) {
      await prisma.empleadoLegajo.update({
        where: { id: l.id },
        data: { valorHoraExtra: esperado },
      });
    }
    tocados++;
  }
  console.log(`  Legajos actualizados: ${tocados}/${todos.length}`);
  return tocados;
}

async function recalcHistorial() {
  const todos = await prisma.empleadoJornalHistorico.findMany({
    select: {
      id: true,
      jornal: true,
      valorHoraExtra: true,
      vigenteDesde: true,
      legajo: { select: { beneficiario: { select: { nombre: true } } } },
    },
  });
  let tocados = 0;
  for (const h of todos) {
    const esperado = derive(h.jornal);
    if (iguales(h.valorHoraExtra, esperado)) continue;
    if (!dryRun) {
      await prisma.empleadoJornalHistorico.update({
        where: { id: h.id },
        data: { valorHoraExtra: esperado },
      });
    }
    tocados++;
  }
  console.log(`  Entradas de historial empleados actualizadas: ${tocados}/${todos.length}`);
  return tocados;
}

async function recalcHistorialCategorias() {
  const todos = await prisma.categoriaEmpleadoHistorico.findMany({
    select: { id: true, jornal: true, valorHoraExtra: true, vigenteDesde: true },
  });
  let tocados = 0;
  for (const h of todos) {
    const esperado = derive(h.jornal);
    if (iguales(h.valorHoraExtra, esperado)) continue;
    if (!dryRun) {
      await prisma.categoriaEmpleadoHistorico.update({
        where: { id: h.id },
        data: { valorHoraExtra: esperado },
      });
    }
    tocados++;
  }
  console.log(
    `  Entradas de historial categorías actualizadas: ${tocados}/${todos.length}`,
  );
  return tocados;
}

/**
 * Reporta conceptos HORAS_EXTRA cuyo `valorUnitario` no coincide con el
 * jornal/8 del mismo ítem (tomado del concepto JORNAL del mismo item). No
 * modifica las liquidaciones; la decisión de rehacerlas es de Dani.
 */
async function reporteLiquidaciones() {
  const items = await prisma.liquidacionItem.findMany({
    where: { liquidacion: { estado: { not: 'BORRADOR' } } },
    select: {
      id: true,
      nombreLibre: true,
      liquidacion: {
        select: {
          id: true,
          semanaInicio: true,
          estado: true,
          obra: { select: { nombre: true } },
        },
      },
      conceptos: {
        where: { tipo: { in: ['JORNAL', 'HORAS_EXTRA'] } },
        select: { tipo: true, valorUnitario: true, cantidad: true },
      },
    },
    orderBy: { liquidacion: { semanaInicio: 'desc' } },
  });

  type Afectado = {
    semana: string;
    obra: string;
    empleado: string;
    jornal: Prisma.Decimal;
    valorHEActual: Prisma.Decimal;
    valorHEEsperado: Prisma.Decimal;
    liqId: string;
    estado: string;
  };

  const afectados: Afectado[] = [];
  for (const i of items) {
    const jornalConcepto = i.conceptos.find((c) => c.tipo === 'JORNAL');
    const heConcepto = i.conceptos.find((c) => c.tipo === 'HORAS_EXTRA');
    if (!jornalConcepto?.valorUnitario || !heConcepto?.valorUnitario) continue;
    const jornal = new Prisma.Decimal(jornalConcepto.valorUnitario);
    const heActual = new Prisma.Decimal(heConcepto.valorUnitario);
    const heEsperado = derive(jornal);
    if (heEsperado && !iguales(heActual, heEsperado)) {
      afectados.push({
        semana: i.liquidacion.semanaInicio.toISOString().slice(0, 10),
        obra: i.liquidacion.obra?.nombre ?? '—',
        empleado: i.nombreLibre,
        jornal,
        valorHEActual: heActual,
        valorHEEsperado: heEsperado,
        liqId: i.liquidacion.id,
        estado: i.liquidacion.estado,
      });
    }
  }

  if (afectados.length === 0) {
    console.log('  ✓ Todas las liquidaciones tienen hora extra consistente con jornal/8');
    return;
  }

  console.log(
    `\n⚠  ${afectados.length} ítem(s) de liquidaciones con hora extra desactualizada (NO se tocan):`,
  );
  console.log(
    '  Semana        Obra                    Empleado                   Jornal     valorHE actual   → esperado'.trimEnd(),
  );
  for (const a of afectados) {
    console.log(
      `  ${a.semana}    ${a.obra.slice(0, 22).padEnd(24)}${a.empleado.slice(0, 25).padEnd(27)}${a.jornal.toFixed(2).padStart(10)}${a.valorHEActual.toFixed(2).padStart(17)}  → ${a.valorHEEsperado.toFixed(2)}  [liq ${a.liqId.slice(0, 8)}, ${a.estado}]`,
    );
  }
  console.log(
    '\n  Para rehacer una liquidación afectada: editar y reconfirmar desde la UI (o hablar con Dani).',
  );
}

async function main() {
  console.log(`→ Recalcular valorHoraExtra = jornal/8${dryRun ? ' (DRY-RUN)' : ''}\n`);

  console.log('• Categorías:');
  await recalcCategorias();
  console.log('\n• Legajos de empleados:');
  await recalcLegajos();
  console.log('\n• Historial de jornal de empleados:');
  await recalcHistorial();
  console.log('\n• Historial de jornal de categorías:');
  await recalcHistorialCategorias();
  console.log('\n• Reporte de liquidaciones:');
  await reporteLiquidaciones();

  console.log(dryRun ? '\n(DRY-RUN — no se escribió nada.)' : '\n✓ Terminado.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => {
    void prisma.$disconnect();
  });
