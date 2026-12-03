import { z } from 'zod';

/**
 * Boolean para query params. `z.coerce.boolean()` no sirve: coacciona
 * cualquier string truthy a `true`, incluido `"false"`. Este helper acepta
 * boolean nativo (JSON body) o los literales `"true"`/`"false"` (query string).
 */
export const zBoolQuery = z.union([
  z.boolean(),
  z.literal('true').transform(() => true),
  z.literal('false').transform(() => false),
]);
