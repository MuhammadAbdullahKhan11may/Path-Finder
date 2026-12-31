import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller.js';
import { ChatService } from './chat.service.js';
import { GeminiService } from './gemini.service.js';
import { StudentContextService } from './student-context.service.js';

@Module({
  controllers: [ChatController],
  providers: [ChatService, GeminiService, StudentContextService],
  exports: [GeminiService, StudentContextService],
})
export class AiModule {}
