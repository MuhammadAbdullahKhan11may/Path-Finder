import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service.js';
import { LoginDto, RegisterDto } from './auth.dto.js';

const ROUNDS = 10;

/** `ver` is the account's tokenVersion at login. Tokens issued before it existed have none, which counts as 0. */
export interface TokenPayload {
  sub: string;
  ver?: number;
}

@Injectable()
export class AuthService {
  // Compared against when the email is unknown, so both failures take equally long.
  private readonly dummyHash = bcrypt.hashSync('no-such-user', ROUNDS);

  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
  ) {}

  async register({ fullName, email, password }: RegisterDto) {
    const passwordHash = await bcrypt.hash(password, ROUNDS);
    const { tokenVersion, ...user } = await this.users.create({ fullName, email, passwordHash });
    return { token: await this.sign(user.id, tokenVersion), user };
  }

  async login({ email, password }: LoginDto) {
    const found = await this.users.findWithHashByEmail(email);
    const matches = await bcrypt.compare(password, found?.passwordHash ?? this.dummyHash);
    if (!found || !matches) throw new UnauthorizedException('Incorrect email or password');
    const { passwordHash: _, tokenVersion, ...user } = found;
    return { token: await this.sign(user.id, tokenVersion), user };
  }

  /** Ends the student's logins on every device. */
  logout(userId: string, tokenVersion: number) {
    return this.users.endSessions(userId, tokenVersion);
  }

  private sign(userId: string, tokenVersion: number) {
    return this.jwt.signAsync({ sub: userId, ver: tokenVersion } satisfies TokenPayload);
  }
}
