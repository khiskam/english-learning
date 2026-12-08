import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class ListCardsDto extends PaginationDto {
  @IsOptional() @IsUUID() deckId?: string;
  @IsOptional() @IsString() @MaxLength(300) search?: string;
}
