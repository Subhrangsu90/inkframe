import { fromNodeHeaders } from 'better-auth/node';
import type { RequestHandler } from 'express';
import ApiError from '../../common/utils/api-error';
import type { Auth } from './auth.service';

interface RequestUser {
  id: string;
  name: string;
  email: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- how Express is extended
  namespace Express {
    interface Request {
      /** Set by `authenticate`. */
      user?: RequestUser;
    }
  }
}

/** Refuses a request without a valid session, and sets `req.user` from it. */
const createAuthenticate = (auth: Auth): RequestHandler => {
  return async (req, _res, next) => {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (!session) throw ApiError.unauthorized();

    const { id, name, email } = session.user;
    req.user = { id, name, email };
    next();
  };
};

export { createAuthenticate };
export type { RequestUser };
