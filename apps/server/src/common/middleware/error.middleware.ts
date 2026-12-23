import type { ErrorBody } from '@inkframe/contracts';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import ApiError from '../utils/api-error';

/** Runs when no route matched. */
const notFound: RequestHandler = () => {
  throw ApiError.notFound();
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

  console.error(error);
  const body: ErrorBody = { code: 'internal', message: 'Something went wrong on the server.' };
  res.status(500).json(body);
};

export { errorHandler, notFound };
