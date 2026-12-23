import { Router, type RequestHandler } from 'express';
import { createCollabController } from './collab.controller';
import type { CollabService } from './collab.service';

/** Under /v1/documents. The live connection itself is in collab.live.ts. */
const createCollabRoutes = (service: CollabService, authenticate: RequestHandler) => {
  const controller = createCollabController(service);
  const router = Router();

  router.post('/:id/collab-token', authenticate, controller.issueToken);

  return router;
};

export default createCollabRoutes;
