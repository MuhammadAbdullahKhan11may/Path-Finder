import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class StudentContextService {
  constructor(private readonly prisma: PrismaService) {}

  /** What Gemini is told about a student. Name, email and ids are deliberately left out. */
  async load(userId: string) {
    const [profile, assessment] = await Promise.all([
      this.prisma.studentProfile.findUnique({
        where: { userId },
        omit: { id: true, userId: true, createdAt: true, updatedAt: true },
      }),
      this.prisma.assessment.findFirst({
        where: { studentId: userId },
        orderBy: { submittedAt: 'desc' },
      }),
    ]);
    return { profile, assessment };
  }
}
