import type { ErrorBody, HealthResponse } from '@inkframe/contracts';
import { SCHEMA_VERSION } from '@inkframe-ui/model';
import express, { type ErrorRequestHandler, type Express } from 'express';
import type { Config } from './config/env';

export function createApp(_config: Config): Express {
  const app = express();
  app.disable('x-powered-by');

  const v1 = express.Router();
  // API responses are never cached (product plan, section 4.4).
  v1.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  v1.get('/health', (_req, res) => {
    const body: HealthResponse = { status: 'ok', schemaVersion: SCHEMA_VERSION };
    res.json(body);
  });
  app.use('/v1', v1);

  app.use((_req, res) => {
    const body: ErrorBody = { code: 'not_found', message: 'There is nothing at this address.' };
    res.status(404).json(body);
  });

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    console.error(error);
    const body: ErrorBody = { code: 'internal', message: 'Something went wrong on the server.' };
    res.status(500).json(body);
  };
  app.use(onError);

  return app;
}
