/**
 * Corrige el tipo de beneficiarios que son subcontratistas pero quedaron
 * con otro tipo (EMPLEADO o PROVEEDOR) en la DB. Reportado Marcelo
 * 2026-12-21: Ariel Barrionuevo aparece como "Otro" en el flujo "Mano de
 * obra" porque su tipo es PROVEEDOR; debería ser CONTRATISTA.
 *
 * El importer no sobrescribe el tipo de beneficiarios existentes — por eso
 * los que se crearon manualmente antes del import 2026 quedaron con el tipo
 * que les asignaron, no el que corresponde.
 */
import { PrismaClient, TipoBeneficiario } from '@prisma/client';
const prisma = new PrismaClient();

const CONTRATISTAS = [
  'Leo',
  'Jonas',
  'Ariel Barrionuevo',
  // Los otros ya están OK:
  //   Paez, Johnny Maldonado, Diego Pintor, Sotelo, Ivan, Momo, Matias Oyola
];

async function main() {
  for (const nombre of CONTRATISTAS) {
    const b = await prisma.beneficiario.findFirst({
      where: { nombre },
      select: { id: true, nombre: true, tipo: true },
    });
    if (!b) {
      console.log(`  — ${nombre}: no existe, salteo.`);
      continue;
    }
    if (b.tipo === TipoBeneficiario.CONTRATISTA) {
      console.log(`  ✓ ${nombre}: ya es CONTRATISTA.`);
      continue;
    }
    await prisma.beneficiario.update({
      where: { id: b.id },
      data: { tipo: TipoBeneficiario.CONTRATISTA },
    });
    console.log(`  ↻ ${nombre}: ${b.tipo} → CONTRATISTA`);
  }
}

main().finally(() => prisma.$disconnect());
