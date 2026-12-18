/**
 * Chequea si existen obras duplicadas con el patrón "Bower/Bowuer".
 * Reporta cuántos movimientos/certificaciones/etc. tiene cada una para
 * decidir el merge con seguridad.
 */
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

async function main() {
  const candidatas = await prisma.obra.findMany({
    where: { OR: [{ nombre: 'Bower' }, { nombre: 'Bowuer' }] },
    select: { id: true, nombre: true, activo: true, tipo: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  });
  console.log('Obras encontradas:');
  for (const o of candidatas) {
    const imputaciones = await prisma.imputacion.count({ where: { obraId: o.id } });
    const ingresos = await prisma.movimiento.count({ where: { obraIngresoId: o.id } });
    const liquidaciones = await prisma.liquidacionSemanal.count({ where: { obraId: o.id } });
    const conceptos = await prisma.liquidacionItemConcepto.count({ where: { obraId: o.id } });
    const certificaciones = await prisma.certificacion.count({ where: { obraId: o.id } });
    const contratos = await prisma.contratoCuota.count({ where: { obraId: o.id } });
    const vencimientos = await prisma.vencimientoRecurrente.count({ where: { obraId: o.id } });
    const compromisos = await prisma.compromisoPago.count({ where: { obraId: o.id } });
    const resumenes = await prisma.proveedorResumenItem.count({ where: { obraId: o.id } });
    const adelantos = await prisma.adelantoEmpleado.count({ where: { obraId: o.id } });
    const empleados = await prisma.empleadoLegajo.count({ where: { obraActualId: o.id } });

    console.log(`\n  ${o.nombre.padEnd(10)} id=${o.id} activo=${o.activo}`);
    console.log(`    Imputaciones (egresos):       ${imputaciones}`);
    console.log(`    Movimientos (ingresos obra):  ${ingresos}`);
    console.log(`    Liquidaciones (certs):        ${liquidaciones}`);
    console.log(`    Conceptos de liq:             ${conceptos}`);
    console.log(`    Certificaciones (contrat.):   ${certificaciones}`);
    console.log(`    Contratos (cuotas):           ${contratos}`);
    console.log(`    Vencimientos:                 ${vencimientos}`);
    console.log(`    Compromisos:                  ${compromisos}`);
    console.log(`    Resúmenes de proveedores:     ${resumenes}`);
    console.log(`    Adelantos:                    ${adelantos}`);
    console.log(`    Empleados con obra actual=:   ${empleados}`);
  }
}

main().finally(() => prisma.$disconnect());
