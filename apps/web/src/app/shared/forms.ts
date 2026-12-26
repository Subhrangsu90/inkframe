import { ApiError } from '../core/api';
import type { FieldTree } from '@angular/forms/signals';

export const UNREACHABLE = "nib0 can't be reached. Check your connection, then try again.";

export const TOO_MANY = 'That was a lot at once. Wait a minute, then try again.';

export const notRenamed = (error: unknown): string =>
  error instanceof ApiError
    ? "The name wasn't changed. Reload the page, then try again."
    : UNREACHABLE;

/** What went wrong, for the whole form unless `field` is given. */
export const failure = (message: string, field?: FieldTree<string>) => ({
  kind: 'server',
  message,
  ...(field && { fieldTree: field }),
});

/** Goes to the first field that needs attention. */
export const focusFirstError = (form: FieldTree<unknown>): void =>
  form().errorSummary()[0]?.fieldTree().focusBoundControl();
