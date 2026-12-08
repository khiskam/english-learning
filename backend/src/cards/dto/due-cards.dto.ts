import { IsOptional, IsUUID } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class DueCardsDto extends PaginationDto {
  @IsOptional() @IsUUID() deckId?: string;
}
