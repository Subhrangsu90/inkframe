import type { CollabToken } from '@inkframe/contracts';
import type { Request, Response } from 'express';
import ApiResponse from '../../common/utils/api-response';
import { currentUser } from '../auth/auth.middleware';
import type { CollabService } from './collab.service';

const createCollabController = (service: CollabService) => ({
  issueToken: async (req: Request<{ id: string }>, res: Response) => {
    const token = await service.issueToken(currentUser(req).id, req.params.id, req.body);
    ApiResponse.created<CollabToken>(res, token);
  },
});

export { createCollabController };
