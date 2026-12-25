import {
  email,
  minLength,
  required,
  type FieldTree,
  type SchemaPath,
} from '@angular/forms/signals';
import { PASSWORD_MIN_LENGTH } from '@inkframe/contracts';
import { ApiError, callApi } from '../../core/api';
import { failure, UNREACHABLE } from '../../shared/forms';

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

/** What to say when Better Auth can't answer. */
export const authProblem = (error: unknown): string => {
  if (!(error instanceof ApiError)) return UNREACHABLE;
  return error.status === 429
    ? 'Too many attempts. Wait a few seconds, then try again.'
    : 'Something went wrong on our side. Try again.';
};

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
    const refusal = error instanceof ApiError ? known(error.code) : undefined;
    return refusal ?? failure(authProblem(error));
  }
};

/** The refusals of a new password. */
export const passwordRefusal = (code: string, field: FieldTree<string>) =>
  code === 'PASSWORD_COMPROMISED'
    ? failure('This password was in a data breach elsewhere. Choose another one.', field)
    : undefined;
