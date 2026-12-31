import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard, UserId } from '../auth/jwt-auth.guard.js';
import { ok } from '../common/responses.js';
import { UserThrottlerGuard } from '../common/user-throttler.guard.js';
import { UpdateProfileDto } from './profiles.dto.js';
import { ProfilesService } from './profiles.service.js';

@Controller('students/profile')
@UseGuards(JwtAuthGuard)
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  @Get()
  async get(@UserId() userId: string) {
    const profile = await this.profiles.find(userId);
    return ok(profile, profile ? 'Profile retrieved successfully' : 'No profile yet');
  }

  @Put()
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async save(@UserId() userId: string, @Body() dto: UpdateProfileDto) {
    return ok(await this.profiles.save(userId, dto), 'Profile saved successfully');
  }
}
