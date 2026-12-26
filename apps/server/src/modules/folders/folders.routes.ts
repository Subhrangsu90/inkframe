import { Router, type RequestHandler } from 'express';
import validate from '../../common/middleware/validate.middleware';
import CreateFolderDto from './dto/create-folder.dto';
import UpdateFolderDto from './dto/update-folder.dto';
import { createFoldersController } from './folders.controller';
import type { FoldersService } from './folders.service';

const createFoldersRoutes = (service: FoldersService, authenticate: RequestHandler) => {
  const controller = createFoldersController(service);
  const router = Router();

  router.use(authenticate);
  router.get('/', controller.list);
  router.post('/', validate(CreateFolderDto), controller.create);
  router.patch('/:id', validate(UpdateFolderDto), controller.update);
  router.delete('/:id', controller.delete);

  return router;
};

export default createFoldersRoutes;
