import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
async function main() {
  const candidatas = await prisma.obra.findMany({
    where: { OR: [{ nombre: 'General' }, { nombre: 'Gastos generales' }] },
    select: { id: true, nombre: true, activo: true, tipo: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  });
  for (const o of candidatas) {
    const imp = await prisma.imputacion.count({ where: { obraId: o.id } });
    const liq = await prisma.liquidacionSemanal.count({ where: { obraId: o.id } });
    console.log(`  ${o.nombre.padEnd(20)} id=${o.id.slice(0,8)} tipo=${o.tipo} activo=${o.activo}  imp=${imp}  cert=${liq}  creada=${o.createdAt.toISOString().slice(0,10)}`);
  }
}
main().finally(() => prisma.$disconnect());
