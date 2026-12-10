-- B5/B6 (acta 2026-12-10): soft delete + solicitud de anulación en Movimientos.
-- Idempotente — todas las columnas con IF NOT EXISTS, el índice también.

-- Nuevo valor del enum AuditAccion.
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_enum e ON e.enumtypid = t.oid
    WHERE t.typname = 'AuditAccion' AND e.enumlabel = 'ELIMINAR'
  ) THEN
    ALTER TYPE "AuditAccion" ADD VALUE 'ELIMINAR' AFTER 'ANULAR';
  END IF;
END $$;

ALTER TABLE "Movimiento" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
ALTER TABLE "Movimiento" ADD COLUMN IF NOT EXISTS "deletedById" TEXT;
ALTER TABLE "Movimiento" ADD COLUMN IF NOT EXISTS "deletedReason" TEXT;

ALTER TABLE "Movimiento" ADD COLUMN IF NOT EXISTS "anulacionSolicitadaAt" TIMESTAMP(3);
ALTER TABLE "Movimiento" ADD COLUMN IF NOT EXISTS "anulacionSolicitadaPorId" TEXT;
ALTER TABLE "Movimiento" ADD COLUMN IF NOT EXISTS "anulacionSolicitadaMotivo" TEXT;

CREATE INDEX IF NOT EXISTS "Movimiento_deletedAt_idx" ON "Movimiento"("deletedAt");

DO $$ BEGIN
  ALTER TABLE "Movimiento" ADD CONSTRAINT "Movimiento_deletedById_fkey"
    FOREIGN KEY ("deletedById") REFERENCES "Usuario"("id") ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "Movimiento" ADD CONSTRAINT "Movimiento_anulacionSolicitadaPorId_fkey"
    FOREIGN KEY ("anulacionSolicitadaPorId") REFERENCES "Usuario"("id") ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN null; END $$;
