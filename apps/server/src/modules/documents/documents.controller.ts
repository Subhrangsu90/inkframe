import type { ChangedDocuments, Document, DocumentList } from '@nib0/contracts';
import type { Request, Response } from 'express';
import ApiError from '../../common/utils/api-error';
import ApiResponse from '../../common/utils/api-response';
import { currentUser } from '../auth/auth.middleware';
import type { DocumentsService } from './documents.service';
import ListDocumentsDto from './dto/list-documents.dto';

type IdRequest = Request<{ id: string }>;

const idempotencyKey = (req: Pick<Request, 'get'>): string | undefined => {
  const key = req.get('idempotency-key');
  if (key !== undefined && !/^[\w-]{1,100}$/.test(key)) {
    throw ApiError.badRequest('The Idempotency-Key header is not valid.');
  }
  return key;
};

const createDocumentsController = (service: DocumentsService) => ({
  create: async (req: Request, res: Response) => {
    const document = await service.create(currentUser(req).id, req.body, idempotencyKey(req));
    ApiResponse.created<Document>(res, document);
  },

  duplicate: async (req: IdRequest, res: Response) => {
    const key = idempotencyKey(req);
    const document = await service.duplicate(currentUser(req).id, req.params.id, key);
    ApiResponse.created<Document>(res, document);
  },

  list: async (req: Request, res: Response) => {
    const query = ListDocumentsDto.validate(req.query);
    ApiResponse.ok<DocumentList>(res, await service.list(currentUser(req).id, query));
  },

  open: async (req: IdRequest, res: Response) => {
    ApiResponse.ok<Document>(res, await service.open(currentUser(req).id, req.params.id));
  },

  update: async (req: IdRequest, res: Response) => {
    const document = await service.update(currentUser(req).id, req.params.id, req.body);
    ApiResponse.ok<Document>(res, document);
  },

  trash: async (req: IdRequest, res: Response) => {
    ApiResponse.ok<Document>(res, await service.trash(currentUser(req).id, req.params.id));
  },

  restore: async (req: IdRequest, res: Response) => {
    ApiResponse.ok<Document>(res, await service.restore(currentUser(req).id, req.params.id));
  },

  moveMany: async (req: Request, res: Response) => {
    ApiResponse.ok<ChangedDocuments>(res, await service.moveMany(currentUser(req).id, req.body));
  },

  trashMany: async (req: Request, res: Response) => {
    ApiResponse.ok<ChangedDocuments>(res, await service.trashMany(currentUser(req).id, req.body));
  },

  deleteMany: async (req: Request, res: Response) => {
    ApiResponse.ok<ChangedDocuments>(res, await service.deleteMany(currentUser(req).id, req.body));
  },
});

export { createDocumentsController };
