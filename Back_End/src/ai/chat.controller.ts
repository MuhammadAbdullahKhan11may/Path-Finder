import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard, UserId } from '../auth/jwt-auth.guard.js';
import { ok } from '../common/responses.js';
import { UserThrottlerGuard } from '../common/user-throttler.guard.js';
import { ChatDto, ChatHistoryQuery } from './chat.dto.js';
import { ChatService } from './chat.service.js';

@Controller('ai/chat')
@UseGuards(JwtAuthGuard)
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Post()
  @HttpCode(200)
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  async send(@UserId() userId: string, @Body() dto: ChatDto) {
    return ok(await this.chat.send(userId, dto), 'Reply generated successfully');
  }

  @Get('history')
  async history(@UserId() userId: string, @Query() query: ChatHistoryQuery) {
    return ok(await this.chat.history(userId, query.conversationId), 'Chat history retrieved successfully');
  }
}
