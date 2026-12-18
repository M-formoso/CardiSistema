import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
async function main() {
  const candidatas = await prisma.obra.findMany({
    where: { OR: [{ nombre: 'Mon Petit' }, { nombre: 'Mont Petit' }] },
    select: { id: true, nombre: true, activo: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  });
  for (const o of candidatas) {
    const imputaciones = await prisma.imputacion.count({ where: { obraId: o.id } });
    const liquidaciones = await prisma.liquidacionSemanal.count({ where: { obraId: o.id } });
    const certificaciones = await prisma.certificacion.count({ where: { obraId: o.id } });
    console.log(`  ${o.nombre.padEnd(12)} id=${o.id.slice(0, 8)} activo=${o.activo}  imp=${imputaciones}  cert=${liquidaciones}  contrat=${certificaciones}  creada=${o.createdAt.toISOString().slice(0,10)}`);
  }
}
main().finally(() => prisma.$disconnect());
