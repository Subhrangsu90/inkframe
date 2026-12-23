import { z } from 'zod';
import ApiError from '../utils/api-error';

/**
 * One request's data. A DTO sets `schema` to a schema from `@inkframe/contracts`:
 * `class CreateDocumentDto extends BaseDto { static override schema = CreateDocumentBody; }`
 */
class BaseDto {
  static schema: z.ZodType = z.object({});

  /** Returns the checked data without unknown fields, or throws a 400 that lists every problem. */
  static validate<T>(this: { schema: z.ZodType<T> }, data: unknown): T {
    const result = this.schema.safeParse(data);
    if (result.success) return result.data;

    const details = result.error.issues.map(({ path, message }) => ({
      field: path.join('.'),
      message,
    }));
    throw ApiError.badRequest('The request is not valid.', details);
  }
}

export default BaseDto;
