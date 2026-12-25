import { UpdateDocumentBody } from '@nib0/contracts';
import BaseDto from '../../../common/dto/base.dto';

class UpdateDocumentDto extends BaseDto {
  static override schema = UpdateDocumentBody;
}

export default UpdateDocumentDto;
