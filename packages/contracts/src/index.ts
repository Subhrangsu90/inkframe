import * as z from 'zod';

/** The body of every error response (product plan, section 4.14). */
export const ErrorBody = z.object({
  code: z.string(),
  message: z.string(),
  details: z.unknown().optional(),
});
export type ErrorBody = z.infer<typeof ErrorBody>;

/** `GET /v1/health` */
export const HealthResponse = z.object({
  status: z.literal('ok'),
  schemaVersion: z.number().int().positive(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

/** For new passwords. Older, shorter ones still work. */
export const PASSWORD_MIN_LENGTH = 10;

export * from './documents';
export * from './images';
export * from './collab';
