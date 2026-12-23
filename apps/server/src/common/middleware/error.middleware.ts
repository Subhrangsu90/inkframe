import type { ErrorBody } from '@inkframe/contracts';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import ApiError from '../utils/api-error';

/** Runs when no route matched. */
const notFound: RequestHandler = () => {
  throw ApiError.notFound();
};

/** Express and its body parser mark errors in the request itself with a 4xx status. */
const requestErrorStatus = (error: unknown): number | undefined => {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
};

/** Turns every error into the standard error body. Express knows it by its four parameters. */
const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  // Too late for an error body: Express closes the connection instead.
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof ApiError) {
    const { statusCode, code, message, details } = error;
    const body: ErrorBody = { code, message, details };
    res.status(statusCode).json(body);
    return;
  }

  const status = requestErrorStatus(error);
  if (status !== undefined) {
    // The original message can quote the request, so it isn't passed on.
    const body: ErrorBody = { code: 'bad_request', message: 'The request could not be read.' };
    res.status(status).json(body);
    return;
  }

  console.error(error);
  const body: ErrorBody = { code: 'internal', message: 'Something went wrong on the server.' };
  res.status(500).json(body);
};

export { errorHandler, notFound };
