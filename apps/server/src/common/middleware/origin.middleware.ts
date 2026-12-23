import type { RequestHandler } from 'express';
import ApiError from '../utils/api-error';

const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Accepts changes only from the app's own pages, so another website can't use a
 * signed-in person's cookie. Browsers send `Origin` with every such request.
 */
const requireOrigin = (appOrigin: string): RequestHandler => {
  const allowed = new URL(appOrigin).origin;
  return (req, _res, next) => {
    if (!safeMethods.has(req.method) && req.headers.origin !== allowed) {
      throw ApiError.forbidden('This request did not come from Inkframe.', 'invalid_origin');
    }
    next();
  };
};

export { requireOrigin };
