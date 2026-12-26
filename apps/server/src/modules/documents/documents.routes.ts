import { MAX_CONTENT_BYTES } from '@nib0/contracts';
import express, { Router, type RequestHandler } from 'express';
import type { RequestLimits } from '../../common/middleware/limit.middleware';
import validate from '../../common/middleware/validate.middleware';
import { createDocumentsController } from './documents.controller';
import type { DocumentsService } from './documents.service';
import CreateDocumentDto from './dto/create-document.dto';
import DocumentsDto from './dto/documents.dto';
import MoveDocumentsDto from './dto/move-documents.dto';
import UpdateDocumentDto from './dto/update-document.dto';

/**
 * Creating a document, which can come with its content. It reads larger requests than the
 * others, so it is added before what reads theirs, and only for a person who is signed in.
 */
const createNewDocumentRoutes = (
  service: DocumentsService,
  authenticate: RequestHandler,
  limits: RequestLimits,
) => {
  const controller = createDocumentsController(service);
  const router = Router();

  router.post(
    '/',
    authenticate,
    express.json({ limit: MAX_CONTENT_BYTES }),
    limits.newContent,
    validate(CreateDocumentDto),
    controller.create,
  );

  return router;
};

const createDocumentsRoutes = (
  service: DocumentsService,
  authenticate: RequestHandler,
  limits: RequestLimits,
) => {
  const controller = createDocumentsController(service);
  const router = Router();

  router.use(authenticate);
  router.get('/', controller.list);
  router.post('/move', validate(MoveDocumentsDto), controller.moveMany);
  router.post('/trash', validate(DocumentsDto), controller.trashMany);
  router.post('/delete', validate(DocumentsDto), controller.deleteMany);
  router.get('/:id', controller.open);
  router.patch('/:id', validate(UpdateDocumentDto), controller.update);
  router.post('/:id/duplicate', limits.duplicates, controller.duplicate);
  router.post('/:id/trash', controller.trash);
  router.post('/:id/restore', controller.restore);

  return router;
};

export { createDocumentsRoutes, createNewDocumentRoutes };
