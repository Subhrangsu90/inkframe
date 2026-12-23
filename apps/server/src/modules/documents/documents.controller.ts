import type { Document, DocumentList } from '@inkframe/contracts';
import type { Request, Response } from 'express';
import ApiError from '../../common/utils/api-error';
import ApiResponse from '../../common/utils/api-response';
import { currentUser } from '../auth/auth.middleware';
import type { DocumentsService } from './documents.service';
import ListDocumentsDto from './dto/list-documents.dto';

type IdRequest = Request<{ id: string }>;

const idempotencyKey = (req: Request): string | undefined => {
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

  list: async (req: Request, res: Response) => {
    const query = ListDocumentsDto.validate(req.query);
    ApiResponse.ok<DocumentList>(res, await service.list(currentUser(req).id, query));
  },

  open: async (req: IdRequest, res: Response) => {
    ApiResponse.ok<Document>(res, await service.open(currentUser(req).id, req.params.id));
  },

  rename: async (req: IdRequest, res: Response) => {
    const document = await service.rename(currentUser(req).id, req.params.id, req.body);
    ApiResponse.ok<Document>(res, document);
  },

  trash: async (req: IdRequest, res: Response) => {
    ApiResponse.ok<Document>(res, await service.trash(currentUser(req).id, req.params.id));
  },

  restore: async (req: IdRequest, res: Response) => {
    ApiResponse.ok<Document>(res, await service.restore(currentUser(req).id, req.params.id));
  },
});

export { createDocumentsController };
