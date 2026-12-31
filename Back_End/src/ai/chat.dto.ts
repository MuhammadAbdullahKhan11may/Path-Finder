import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class ChatDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  message: string;

  /** Omit to continue the latest conversation. Send a new UUID to start another. */
  @IsOptional()
  @IsUUID()
  conversationId?: string;
}

export class ChatHistoryQuery {
  @IsOptional()
  @IsUUID()
  conversationId?: string;
}
