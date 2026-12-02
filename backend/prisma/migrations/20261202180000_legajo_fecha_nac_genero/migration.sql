-- Reunión Dani 2/12: nómina oficial con fecha de nacimiento y género.
ALTER TABLE "EmpleadoLegajo" ADD COLUMN IF NOT EXISTS "fechaNacimiento" DATE;
ALTER TABLE "EmpleadoLegajo" ADD COLUMN IF NOT EXISTS "genero" TEXT;
