import { CreateCollabTokenBody } from '@inkframe/contracts';
import BaseDto from '../../../common/dto/base.dto';

class CreateCollabTokenDto extends BaseDto {
  static override schema = CreateCollabTokenBody;
}

export default CreateCollabTokenDto;
