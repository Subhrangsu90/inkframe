import { DocumentStateQuery } from '@nib0/contracts';
import BaseDto from '../../../common/dto/base.dto';

class DocumentStateDto extends BaseDto {
  static override schema = DocumentStateQuery;
}

export default DocumentStateDto;
