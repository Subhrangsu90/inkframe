import { CreateDocumentBody } from '@inkframe/contracts';
import BaseDto from '../../../common/dto/base.dto';

class CreateDocumentDto extends BaseDto {
  static override schema = CreateDocumentBody;
}

export default CreateDocumentDto;
