import express, { type Express, type RequestHandler } from 'express';
import type { Config } from './common/config/env';
import { errorHandler, notFound } from './common/middleware/error.middleware';
import healthRoutes from './modules/health/health.routes';

/** API responses are never cached (product plan, section 4.4). */
const noStore: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

const createApp = (_config: Config): Express => {
  const app = express();
  app.disable('x-powered-by');

  app.use('/v1', noStore);
  app.use('/v1/health', healthRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
};

export { createApp };
