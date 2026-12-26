import type { FieldTree } from '@angular/forms/signals';
import { MAX_FOLDER_LEVELS, MAX_FOLDERS } from '@nib0/contracts';
import { ApiError } from '../core/api';

export const UNREACHABLE = "nib0 can't be reached. Check your connection, then try again.";

const TOO_MANY = 'That was a lot at once. Wait a minute, then try again.';

/** By the server's code for them. */
const REASONS: Partial<Record<string, string>> = {
  too_many_requests: TOO_MANY,
  folder_not_found: 'This folder no longer exists. Reload the page to see your folders.',
  too_many_folders: `You have ${MAX_FOLDERS} folders, and there can't be more. Delete one first.`,
  too_deep: `Folders can be at most ${MAX_FOLDER_LEVELS} levels deep. Choose a place higher up.`,
  folder_in_itself: "A folder can't be moved into itself. Reload the page, then try again.",
};

/** Why something didn't work. `otherwise` is for errors that say nothing more. */
export const reasonOf = (error: unknown, otherwise: string): string =>
  error instanceof ApiError ? (REASONS[error.code] ?? otherwise) : UNREACHABLE;

export const notRenamed = (error: unknown): string =>
  reasonOf(error, "The name wasn't changed. Reload the page, then try again.");

/** What went wrong, for the whole form unless `field` is given. */
export const failure = (message: string, field?: FieldTree<string>) => ({
  kind: 'server',
  message,
  ...(field && { fieldTree: field }),
});

/** Goes to the first field that needs attention. */
export const focusFirstError = (form: FieldTree<unknown>): void =>
  form().errorSummary()[0]?.fieldTree().focusBoundControl();
