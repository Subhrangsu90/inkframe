import express, { type Express, type RequestHandler } from 'express';
import { errorHandler, notFound } from './common/middleware/error.middleware';
import createAuthRoutes from './modules/auth/auth.routes';
import type { Auth } from './modules/auth/auth.service';
import healthRoutes from './modules/health/health.routes';

/** API responses are never cached (product plan, section 4.4). */
const noStore: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

const createApp = ({ auth }: { auth: Auth }): Express => {
  const app = express();
  app.disable('x-powered-by');

  app.use(['/v1', '/api'], noStore);
  app.use(createAuthRoutes(auth));
  app.use('/v1/health', healthRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
};

export { createApp };
