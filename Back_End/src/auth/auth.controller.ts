import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { ok } from '../common/responses.js';
import { emailAndIp, UserThrottlerGuard } from '../common/user-throttler.guard.js';
import { LoginDto, RegisterDto } from './auth.dto.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard, TokenVersion, UserId } from './jwt-auth.guard.js';

@Controller('auth')
@UseGuards(UserThrottlerGuard)
// 20 tries a minute for one email from one address, and 100 for the address as a whole.
@Throttle({ default: { limit: 20, ttl: 60_000, getTracker: emailAndIp }, wide: { limit: 100, ttl: 60_000 } })
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  async register(@Body() dto: RegisterDto) {
    return ok(await this.auth.register(dto), 'Account created successfully');
  }

  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto) {
    return ok(await this.auth.login(dto), 'Logged in successfully');
  }

  // The limits above are for guessing passwords. Here they would only stop a shared network from logging out.
  @Post('logout')
  @HttpCode(200)
  @SkipThrottle({ default: true, wide: true })
  @UseGuards(JwtAuthGuard)
  async logout(@UserId() userId: string, @TokenVersion() tokenVersion: number) {
    await this.auth.logout(userId, tokenVersion);
    return ok(null, 'Logged out successfully');
  }
}
