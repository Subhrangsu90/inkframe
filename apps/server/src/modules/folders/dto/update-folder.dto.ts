import { UpdateFolderBody } from '@nib0/contracts';
import BaseDto from '../../../common/dto/base.dto';

class UpdateFolderDto extends BaseDto {
  static override schema = UpdateFolderBody;
}

export default UpdateFolderDto;
