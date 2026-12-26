import { MoveDocumentsBody } from '@nib0/contracts';
import BaseDto from '../../../common/dto/base.dto';

class MoveDocumentsDto extends BaseDto {
  static override schema = MoveDocumentsBody;
}

export default MoveDocumentsDto;
