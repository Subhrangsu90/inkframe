import { Router, type RequestHandler } from 'express';
import type { Db } from '../../common/config/db';
import validate from '../../common/middleware/validate.middleware';
import { createDocumentsController } from './documents.controller';
import { createDocumentsService } from './documents.service';
import CreateDocumentDto from './dto/create-document.dto';
import UpdateDocumentDto from './dto/update-document.dto';

const createDocumentsRoutes = (db: Db, authenticate: RequestHandler) => {
  const controller = createDocumentsController(createDocumentsService(db));
  const router = Router();

  router.use(authenticate);
  router.post('/', validate(CreateDocumentDto), controller.create);
  router.get('/', controller.list);
  router.get('/:id', controller.open);
  router.patch('/:id', validate(UpdateDocumentDto), controller.rename);
  router.post('/:id/trash', controller.trash);
  router.post('/:id/restore', controller.restore);

  return router;
};

export default createDocumentsRoutes;
