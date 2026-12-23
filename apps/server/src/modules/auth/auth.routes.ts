import { toNodeHandler } from 'better-auth/node';
import { Router } from 'express';
import type { Auth } from './auth.service';

/**
 * Better Auth answers everything under /api/auth and reads the request body
 * itself, so this must come before any body parser.
 */
const createAuthRoutes = (auth: Auth) => {
  const router = Router();
  router.all('/api/auth/*path', toNodeHandler(auth));
  return router;
};

export default createAuthRoutes;
