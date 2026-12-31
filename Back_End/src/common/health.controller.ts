import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ok } from './responses.js';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check() {
    try {
      // A real table, so an empty or wrong database is noticed too.
      await this.prisma.user.findFirst({ select: { id: true } });
    } catch {
      throw new ServiceUnavailableException('The database is not ready');
    }
    return ok({ status: 'ok', database: 'up' }, 'Path Finder API is running');
  }
}
