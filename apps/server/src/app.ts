import express, { type Express, type RequestHandler } from 'express';
import { clientAddress } from './common/middleware/client-address.middleware';
import { errorHandler, notFound } from './common/middleware/error.middleware';
import { requireOrigin } from './common/middleware/origin.middleware';
import { requestLog } from './common/middleware/request-log.middleware';
import { createAuthenticate } from './modules/auth/auth.middleware';
import createAuthRoutes from './modules/auth/auth.routes';
import type { Auth } from './modules/auth/auth.service';
import createCollabRoutes from './modules/collab/collab.routes';
import type { CollabService } from './modules/collab/collab.service';
import createDocumentsRoutes from './modules/documents/documents.routes';
import type { DocumentsService } from './modules/documents/documents.service';
import healthRoutes from './modules/health/health.routes';
import { createDocumentImagesRoutes, createImagesRoutes } from './modules/images/images.routes';
import type { ImagesService } from './modules/images/images.service';

/** API responses are never cached (product plan, section 4.4). */
const noStore: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};

interface AppOptions {
  appOrigin: string;
  /** Sent by the app's host with every request it passes on. */
  originSecret?: string;
  auth: Auth;
  documents: DocumentsService;
  collab: CollabService;
  images: ImagesService;
}

const createApp = ({
  appOrigin,
  originSecret,
  auth,
  documents,
  collab,
  images,
}: AppOptions): Express => {
  const app = express();
  app.disable('x-powered-by');

  app.use(['/v1', '/api'], noStore);
  // Asked every few seconds by the host, so it stays out of the log.
  app.use('/v1/health', healthRoutes);

  app.use(requestLog);
  app.use(clientAddress(originSecret));
  app.use(createAuthRoutes(auth));

  app.use('/v1', requireOrigin(appOrigin), express.json({ limit: '100kb' }));
  const authenticate = createAuthenticate(auth);
  app.use('/v1/documents', createCollabRoutes(collab, authenticate));
  app.use('/v1/documents', createDocumentImagesRoutes(images, authenticate));
  app.use('/v1/documents', createDocumentsRoutes(documents, authenticate));
  app.use('/v1/images', createImagesRoutes(images, authenticate));

  app.use(notFound);
  app.use(errorHandler);

  return app;
};

export { createApp };
