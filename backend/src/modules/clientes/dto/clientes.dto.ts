import { z } from 'zod';
import { createZodDto } from 'nestjs-zod';

export const CreateClienteSchema = z.object({
  nombre: z.string().min(1).max(200),
  cuitCuil: z.string().max(20).optional(),
  contacto: z.string().max(200).optional(),
  observaciones: z.string().max(500).optional(),
});
export class CreateClienteDto extends createZodDto(CreateClienteSchema) {}

export const UpdateClienteSchema = CreateClienteSchema.partial();
export class UpdateClienteDto extends createZodDto(UpdateClienteSchema) {}

export const FiltrosClienteSchema = z.object({
  activo: z.coerce.boolean().optional(),
  q: z.string().optional(),
});
export class FiltrosClienteDto extends createZodDto(FiltrosClienteSchema) {}
