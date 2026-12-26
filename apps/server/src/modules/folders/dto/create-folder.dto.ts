import { CreateFolderBody } from '@nib0/contracts';
import BaseDto from '../../../common/dto/base.dto';

class CreateFolderDto extends BaseDto {
  static override schema = CreateFolderBody;
}

export default CreateFolderDto;
