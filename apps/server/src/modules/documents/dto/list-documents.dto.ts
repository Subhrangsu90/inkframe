import { ListDocumentsQuery } from '@inkframe/contracts';
import BaseDto from '../../../common/dto/base.dto';

class ListDocumentsDto extends BaseDto {
  static override schema = ListDocumentsQuery;
}

export default ListDocumentsDto;
