import type { ChangedDocuments, Folder, FolderList } from '@nib0/contracts';
import type { Request, Response } from 'express';
import ApiResponse from '../../common/utils/api-response';
import { currentUser } from '../auth/auth.middleware';
import type { FoldersService } from './folders.service';

type IdRequest = Request<{ id: string }>;

const createFoldersController = (service: FoldersService) => ({
  list: async (req: Request, res: Response) => {
    ApiResponse.ok<FolderList>(res, await service.list(currentUser(req).id));
  },

  create: async (req: Request, res: Response) => {
    ApiResponse.created<Folder>(res, await service.create(currentUser(req).id, req.body));
  },

  update: async (req: IdRequest, res: Response) => {
    const folder = await service.update(currentUser(req).id, req.params.id, req.body);
    ApiResponse.ok<Folder>(res, folder);
  },

  delete: async (req: IdRequest, res: Response) => {
    const trashed = await service.delete(currentUser(req).id, req.params.id);
    ApiResponse.ok<ChangedDocuments>(res, trashed);
  },
});

export { createFoldersController };
