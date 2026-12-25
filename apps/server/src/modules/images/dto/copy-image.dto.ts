import { CopyImageBody } from '@nib0/contracts';
import BaseDto from '../../../common/dto/base.dto';

class CopyImageDto extends BaseDto {
  static override schema = CopyImageBody;
}

export default CopyImageDto;
