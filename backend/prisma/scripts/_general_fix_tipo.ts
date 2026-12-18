/**
 * Corrige el tipo de la obra "General" a GENERAL (el importador la había
 * creado como OBRA). Reportado por Marcelo 2026-12-18.
 */
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
async function main() {
  const obra = await prisma.obra.findUnique({ where: { nombre: 'General' } });
  if (!obra) throw new Error('No existe la obra "General"');
  if (obra.tipo === 'GENERAL') {
    console.log('Ya tiene tipo GENERAL, nada que hacer.');
    return;
  }
  await prisma.obra.update({
    where: { id: obra.id },
    data: { tipo: 'GENERAL' },
  });
  console.log(`✓ Obra "General" (${obra.id}) actualizada tipo=${obra.tipo} → GENERAL`);
}
main().finally(() => prisma.$disconnect());
