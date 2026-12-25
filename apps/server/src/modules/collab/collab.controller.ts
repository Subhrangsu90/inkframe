import type { CollabToken } from '@nib0/contracts';
import type { Request, Response } from 'express';
import ApiResponse from '../../common/utils/api-response';
import { currentUser } from '../auth/auth.middleware';
import type { CollabService } from './collab.service';
import DocumentStateDto from './dto/document-state.dto';

const createCollabController = (service: CollabService) => ({
  issueToken: async (req: Request<{ id: string }>, res: Response) => {
    const token = await service.issueToken(currentUser(req).id, req.params.id, req.body);
    ApiResponse.created<CollabToken>(res, token);
  },

  readState: async (req: Request<{ id: string }>, res: Response) => {
    const query = DocumentStateDto.validate(req.query);
    const state = await service.readState(currentUser(req).id, req.params.id, query);
    await ApiResponse.bytes(req, res, state);
  },
});

export { createCollabController };
