-- Reunión Dani 3/12:
-- 1. Nuevo tipo BOLETO en conceptos de liquidación (cant × valor, suma al pago).
-- 2. Categoría opcional en LiquidacionItemConcepto para categorizar viáticos.

ALTER TYPE "TipoConceptoLiquidacion" ADD VALUE IF NOT EXISTS 'BOLETO';

ALTER TABLE "LiquidacionItemConcepto"
  ADD COLUMN IF NOT EXISTS "categoriaId" TEXT;

CREATE INDEX IF NOT EXISTS "LiquidacionItemConcepto_categoriaId_idx"
  ON "LiquidacionItemConcepto"("categoriaId");

DO $$ BEGIN
  ALTER TABLE "LiquidacionItemConcepto"
    ADD CONSTRAINT "LiquidacionItemConcepto_categoriaId_fkey"
    FOREIGN KEY ("categoriaId") REFERENCES "CategoriaGasto"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
