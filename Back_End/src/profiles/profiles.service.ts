import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UpdateProfileDto } from './profiles.dto.js';

@Injectable()
export class ProfilesService {
  constructor(private readonly prisma: PrismaService) {}

  find(userId: string) {
    return this.prisma.studentProfile.findUnique({ where: { userId } });
  }

  save(userId: string, dto: UpdateProfileDto) {
    // Lists are never null in the database: null clears them to [].
    const list = (value?: string[] | null) => (value === null ? [] : value);
    const data = {
      educationLevel: dto.educationLevel,
      academicStream: dto.academicStream,
      budget: dto.budget,
      preferredLocation: dto.preferredLocation,
      careerGoals: dto.careerGoals,
      subjects: list(dto.subjects),
      interests: list(dto.interests),
      skills: list(dto.skills),
      grades: dto.grades === null ? Prisma.DbNull : (dto.grades as Prisma.InputJsonValue | undefined),
    };
    return this.prisma.studentProfile.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  }
}
