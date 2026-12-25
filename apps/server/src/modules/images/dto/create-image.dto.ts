import { CreateImageBody } from '@nib0/contracts';
import BaseDto from '../../../common/dto/base.dto';

class CreateImageDto extends BaseDto {
  static override schema = CreateImageBody;
}

export default CreateImageDto;
