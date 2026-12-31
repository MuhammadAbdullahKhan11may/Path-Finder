import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateAssessmentDto } from './assessments.dto.js';

@Injectable()
export class AssessmentsService {
  constructor(private readonly prisma: PrismaService) {}

  create(studentId: string, dto: CreateAssessmentDto) {
    return this.prisma.assessment.create({
      data: { studentId, answers: dto.answers as Prisma.InputJsonObject },
    });
  }

  latest(studentId: string) {
    return this.prisma.assessment.findFirst({ where: { studentId }, orderBy: { submittedAt: 'desc' } });
  }
}
