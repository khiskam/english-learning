import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}
  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, displayName: true, email: true, createdAt: true },
    });
    if (!user)
      throw new BadRequestException({
        code: 'USER_NOT_FOUND',
        message: 'Пользователь не найден',
      });
    return user;
  }
  async updateProfile(userId: string, input: UpdateProfileDto) {
    const displayName = input.displayName.trim();
    if (!displayName)
      throw new NotFoundException({
        code: 'INVALID_NAME',
        message: 'Имя обязательно',
      });
    return this.prisma.user.update({
      where: { id: userId },
      data: { displayName },
      select: { id: true, displayName: true, email: true, createdAt: true },
    });
  }
}
