import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../auth/auth.guard';
import type { CurrentUserContext } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiCookieAuth('access_token')
@Controller('users')
@UseGuards(AuthGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}
  @Get('me') getProfile(@CurrentUser() user: CurrentUserContext) {
    return this.users.getProfile(user.id);
  }
  @Patch('me') updateProfile(
    @CurrentUser() user: CurrentUserContext,
    @Body() input: UpdateProfileDto,
  ) {
    return this.users.updateProfile(user.id, input);
  }
}
