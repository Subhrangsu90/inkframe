import type { Image, ImageUpload, LinkedImages } from '@nib0/contracts';
import type { Request, Response } from 'express';
import ApiResponse from '../../common/utils/api-response';
import { currentUser } from '../auth/auth.middleware';
import type { ImagesService } from './images.service';

type IdRequest = Request<{ id: string }>;

const createImagesController = (service: ImagesService) => ({
  create: async (req: IdRequest, res: Response) => {
    const upload = await service.create(currentUser(req).id, req.params.id, req.body);
    ApiResponse.created<ImageUpload>(res, upload);
  },

  copy: async (req: IdRequest, res: Response) => {
    const image = await service.copy(currentUser(req).id, req.params.id, req.body);
    ApiResponse.created<Image>(res, image);
  },

  link: async (req: IdRequest, res: Response) => {
    const linked = await service.link(currentUser(req).id, req.params.id, req.body);
    ApiResponse.ok<LinkedImages>(res, linked);
  },

  finish: async (req: IdRequest, res: Response) => {
    ApiResponse.ok<Image>(res, await service.finish(currentUser(req).id, req.params.id));
  },

  open: async (req: IdRequest, res: Response) => {
    ApiResponse.ok<Image>(res, await service.open(currentUser(req).id, req.params.id));
  },

  file: async (req: IdRequest, res: Response) => {
    res.redirect(302, await service.file(currentUser(req).id, req.params.id));
  },
});

export { createImagesController };
