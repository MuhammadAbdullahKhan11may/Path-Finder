import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from '../users/users.service.js';
import type { TokenPayload } from './auth.service.js';

const SESSION_ENDED = 'Your session is invalid or has expired. Please log in again.';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly users: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme.toLowerCase() !== 'bearer' || !token) {
      throw new UnauthorizedException('Please log in to continue');
    }
    let payload: TokenPayload;
    try {
      payload = await this.jwt.verifyAsync<TokenPayload>(token);
    } catch {
      throw new UnauthorizedException(SESSION_ENDED);
    }
    const found = await this.users.findForSession(payload.sub);
    if (!found) throw new UnauthorizedException('This account no longer exists');
    const { tokenVersion, ...user } = found;
    if ((payload.ver ?? 0) !== tokenVersion) throw new UnauthorizedException(SESSION_ENDED);
    req.user = user;
    req.tokenVersion = tokenVersion;
    return true;
  }
}

/** The signed-in student's id. Every query is scoped to it; ids are never taken from the request. */
export const UserId = createParamDecorator(
  (_: unknown, context: ExecutionContext): string => context.switchToHttp().getRequest().user.id,
);

/** The version in the token used for this request. */
export const TokenVersion = createParamDecorator(
  (_: unknown, context: ExecutionContext): number => context.switchToHttp().getRequest().tokenVersion,
);
