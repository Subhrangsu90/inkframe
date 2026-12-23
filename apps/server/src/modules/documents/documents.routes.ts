import { Router, type RequestHandler } from 'express';
import validate from '../../common/middleware/validate.middleware';
import { createDocumentsController } from './documents.controller';
import type { DocumentsService } from './documents.service';
import CreateDocumentDto from './dto/create-document.dto';
import UpdateDocumentDto from './dto/update-document.dto';

const createDocumentsRoutes = (service: DocumentsService, authenticate: RequestHandler) => {
  const controller = createDocumentsController(service);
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
