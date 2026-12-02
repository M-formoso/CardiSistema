-- Reunión Dani 2/12: agregar BONO al enum de conceptos de liquidación
-- Idempotente: IF NOT EXISTS por si el valor ya existe en la DB.
ALTER TYPE "TipoConceptoLiquidacion" ADD VALUE IF NOT EXISTS 'BONO';
