import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { AiModule } from './ai/ai.module.js';
import { AssessmentsModule } from './assessments/assessments.module.js';
import { AuthModule } from './auth/auth.module.js';
import { validateEnv } from './common/env.js';
import { HealthController } from './common/health.controller.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ProfilesModule } from './profiles/profiles.module.js';
import { RecommendationsModule } from './recommendations/recommendations.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    // Only applies where UserThrottlerGuard is used; each route sets its own limits.
    // "wide" is a second, broader limit that is off (0) unless a route sets it.
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }, { name: 'wide', ttl: 60_000, limit: 0 }]),
    PrismaModule,
    AuthModule,
    ProfilesModule,
    AssessmentsModule,
    AiModule,
    RecommendationsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
