import {
  email,
  minLength,
  required,
  type FieldTree,
  type SchemaPath,
} from '@angular/forms/signals';
import { PASSWORD_MIN_LENGTH } from '@inkframe/contracts';
import { ApiError, callApi } from '../../core/api';

export const PASSWORD_HELP = `At least ${PASSWORD_MIN_LENGTH} characters`;

export const emailRules = (path: SchemaPath<string>): void => {
  required(path, { message: 'Enter your email address.' });
  email(path, { message: 'Enter an email address like name@example.com.' });
};

export const newPasswordRules = (path: SchemaPath<string>): void => {
  required(path, { message: 'Choose a password.' });
  minLength(path, PASSWORD_MIN_LENGTH, {
    message: `Use at least ${PASSWORD_MIN_LENGTH} characters.`,
  });
};

/** What went wrong, for the whole form unless `field` is given. */
export const failure = (message: string, field?: FieldTree<string>) => ({
  kind: 'server',
  message,
  ...(field && { fieldTree: field }),
});

/**
 * Asks Better Auth. The answer is the error to show, or undefined when it worked.
 * `known` are the refusals the page has its own words for.
 */
export const askAuth = async (
  path: string,
  body: object,
  known: (code: string) => ReturnType<typeof failure> | undefined = () => undefined,
): Promise<ReturnType<typeof failure> | undefined> => {
  try {
    await callApi('POST', `/api/auth${path}`, body);
    return undefined;
  } catch (error) {
    if (!(error instanceof ApiError)) {
      return failure("Inkframe can't be reached. Check your connection, then try again.");
    }
    if (error.status === 429) {
      return failure('Too many attempts. Wait a few seconds, then try again.');
    }
    return known(error.code) ?? failure('Something went wrong on our side. Try again.');
  }
};

/** The refusals of a new password. */
export const passwordRefusal = (code: string, field: FieldTree<string>) =>
  code === 'PASSWORD_COMPROMISED'
    ? failure('This password was in a data breach elsewhere. Choose another one.', field)
    : undefined;

/** Goes to the first field that needs attention. */
export const focusFirstError = (form: FieldTree<unknown>): void =>
  form().errorSummary()[0]?.fieldTree().focusBoundControl();
