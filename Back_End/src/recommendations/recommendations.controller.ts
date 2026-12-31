import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard, UserId } from '../auth/jwt-auth.guard.js';
import { ok } from '../common/responses.js';
import { UserThrottlerGuard } from '../common/user-throttler.guard.js';
import { RecommendationsService } from './recommendations.service.js';

@Controller('recommendations')
@UseGuards(JwtAuthGuard)
export class RecommendationsController {
  constructor(private readonly recommendations: RecommendationsService) {}

  @Post('generate')
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async generate(@UserId() userId: string) {
    return ok(await this.recommendations.generate(userId), 'Recommendations generated successfully');
  }

  @Get('latest')
  async latest(@UserId() userId: string) {
    const latest = await this.recommendations.latest(userId);
    return ok(latest, latest ? 'Recommendation retrieved successfully' : 'No recommendation yet');
  }
}
