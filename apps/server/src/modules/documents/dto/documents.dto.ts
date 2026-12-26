import { DocumentsBody } from '@nib0/contracts';
import BaseDto from '../../../common/dto/base.dto';

/** Several documents, or all of them. */
class DocumentsDto extends BaseDto {
  static override schema = DocumentsBody;
}

export default DocumentsDto;
