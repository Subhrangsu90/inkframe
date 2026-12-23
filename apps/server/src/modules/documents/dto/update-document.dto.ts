import { UpdateDocumentBody } from '@inkframe/contracts';
import BaseDto from '../../../common/dto/base.dto';

class UpdateDocumentDto extends BaseDto {
  static override schema = UpdateDocumentBody;
}

export default UpdateDocumentDto;
