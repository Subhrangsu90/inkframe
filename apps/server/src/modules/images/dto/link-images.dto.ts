import { LinkImagesBody } from '@nib0/contracts';
import BaseDto from '../../../common/dto/base.dto';

class LinkImagesDto extends BaseDto {
  static override schema = LinkImagesBody;
}

export default LinkImagesDto;
