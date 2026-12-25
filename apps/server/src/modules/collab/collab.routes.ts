import { Router, type RequestHandler } from 'express';
import validate from '../../common/middleware/validate.middleware';
import { createCollabController } from './collab.controller';
import type { CollabService } from './collab.service';
import CreateCollabTokenDto from './dto/create-collab-token.dto';

/** Under /v1/documents. The live connection itself is in collab.live.ts. */
const createCollabRoutes = (service: CollabService, authenticate: RequestHandler) => {
  const controller = createCollabController(service);
  const router = Router();

  router.post(
    '/:id/collab-token',
    authenticate,
    validate(CreateCollabTokenDto),
    controller.issueToken,
  );

  router.get('/:id/state', authenticate, controller.readState);

  return router;
};

export default createCollabRoutes;
