import { z } from 'zod';
import { HttpError } from './errors.ts';

export function validate<T extends z.ZodType>(
  schema: T,
  input: unknown,
): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const details = result.error.issues.map((issue) => ({
    field: issue.path.map(String).join('.'),
    message: 'Invalid value',
  }));

  throw new HttpError(
    400,
    'VALIDATION_ERROR',
    'Request validation failed',
    details,
  );
}
