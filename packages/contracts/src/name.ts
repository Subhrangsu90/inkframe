import * as z from 'zod/mini';

/** One line of text. Control characters are refused; Postgres can't store all of them. */
export const Name = z
  .string()
  .check(z.trim(), z.maxLength(255), z.regex(/^\P{Cc}*$/u, 'Must not contain control characters'));
