import { Router, type RequestHandler } from 'express';
import type { RequestLimits } from '../../common/middleware/limit.middleware';
import validate from '../../common/middleware/validate.middleware';
import CopyImageDto from './dto/copy-image.dto';
import CreateImageDto from './dto/create-image.dto';
import LinkImagesDto from './dto/link-images.dto';
import { createImagesController } from './images.controller';
import type { ImagesService } from './images.service';

/** Under `/v1/documents`: images that are added to a document. */
const createDocumentImagesRoutes = (
  service: ImagesService,
  authenticate: RequestHandler,
  limits: RequestLimits,
) => {
  const controller = createImagesController(service);
  const router = Router();

  router.post(
    '/:id/images',
    authenticate,
    limits.uploads,
    validate(CreateImageDto),
    controller.create,
  );
  router.post(
    '/:id/images/copy',
    authenticate,
    limits.imageCopies,
    validate(CopyImageDto),
    controller.copy,
  );
  router.post('/:id/images/link', authenticate, validate(LinkImagesDto), controller.link);

  return router;
};

/** Under `/v1/images`. */
const createImagesRoutes = (service: ImagesService, authenticate: RequestHandler) => {
  const controller = createImagesController(service);
  const router = Router();

  router.use(authenticate);
  router.get('/:id', controller.open);
  router.get('/:id/file', controller.file);
  router.post('/:id/uploaded', controller.finish);

  return router;
};

export { createDocumentImagesRoutes, createImagesRoutes };
