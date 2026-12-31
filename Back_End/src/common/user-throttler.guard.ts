import { type ExecutionContext, Injectable } from '@nestjs/common';
import { normalizeIp, ThrottlerGuard, type ThrottlerLimitDetail, type ThrottlerRequest } from '@nestjs/throttler';

/**
 * For login and registration, where there is no student yet. Students sharing a school's address
 * get separate counts. The library stores only a hash of this.
 */
export function emailAndIp(req: Record<string, any>): string {
  const email: unknown = req.body?.email;
  return `${normalizeIp(req.ip)}|${typeof email === 'string' ? email.trim().toLowerCase().slice(0, 254) : ''}`;
}

/** Counts requests per signed-in student, or per IP when there is none. */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    return req.user?.id ?? super.getTracker(req);
  }

  protected async handleRequest(request: ThrottlerRequest): Promise<boolean> {
    return request.limit === 0 || super.handleRequest(request);
  }

  protected async getErrorMessage(_: ExecutionContext, { ttl }: ThrottlerLimitDetail): Promise<string> {
    if (ttl > 60_000) return 'You have reached the limit for today. Please try again tomorrow.';
    return 'Too many requests. Please wait a minute and try again.';
  }
}
