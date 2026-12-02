-- Reunión Dani 2/12: unificar "empresas" en una sola tabla.
-- Movimiento y Cheque pasan a referenciar Empresa como origen.

ALTER TABLE "Movimiento" ADD COLUMN IF NOT EXISTS "empresaId" TEXT;
ALTER TABLE "Cheque" ADD COLUMN IF NOT EXISTS "empresaId" TEXT;

CREATE INDEX IF NOT EXISTS "Movimiento_empresaId_idx" ON "Movimiento"("empresaId");
CREATE INDEX IF NOT EXISTS "Cheque_empresaId_idx" ON "Cheque"("empresaId");

DO $$ BEGIN
  ALTER TABLE "Movimiento"
    ADD CONSTRAINT "Movimiento_empresaId_fkey"
    FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "Cheque"
    ADD CONSTRAINT "Cheque_empresaId_fkey"
    FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
