import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** The only user fields that may leave the API. */
export const publicUser = {
  id: true,
  fullName: true,
  email: true,
  role: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

/** For the server only: tokenVersion must be taken off before a user is returned. */
const sessionUser = { ...publicUser, tokenVersion: true } satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: { fullName: string; email: string; passwordHash: string }) {
    try {
      return await this.prisma.user.create({ data, select: sessionUser });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('An account with this email already exists');
      }
      throw e;
    }
  }

  findForSession(id: string) {
    return this.prisma.user.findUnique({ where: { id }, select: sessionUser });
  }

  findWithHashByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email }, select: { ...sessionUser, passwordHash: true } });
  }

  /** Ends every login made with this version. Repeating it does nothing, so it cannot end a newer login. */
  async endSessions(id: string, tokenVersion: number) {
    await this.prisma.user.updateMany({ where: { id, tokenVersion }, data: { tokenVersion: { increment: 1 } } });
  }
}
