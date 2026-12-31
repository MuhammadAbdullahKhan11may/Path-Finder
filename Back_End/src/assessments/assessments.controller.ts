import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard, UserId } from '../auth/jwt-auth.guard.js';
import { ok } from '../common/responses.js';
import { UserThrottlerGuard } from '../common/user-throttler.guard.js';
import { CreateAssessmentDto } from './assessments.dto.js';
import { AssessmentsService } from './assessments.service.js';

@Controller('assessments')
@UseGuards(JwtAuthGuard)
export class AssessmentsController {
  constructor(private readonly assessments: AssessmentsService) {}

  // Every submission adds a row, so there is a daily limit as well.
  @Post()
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 }, wide: { limit: 100, ttl: 86_400_000 } })
  async create(@UserId() userId: string, @Body() dto: CreateAssessmentDto) {
    return ok(await this.assessments.create(userId, dto), 'Assessment submitted successfully');
  }

  @Get('latest')
  async latest(@UserId() userId: string) {
    const latest = await this.assessments.latest(userId);
    return ok(latest, latest ? 'Assessment retrieved successfully' : 'No assessment yet');
  }
}
