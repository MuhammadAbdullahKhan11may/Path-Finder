import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';

/** Turns every error into { success: false, message }. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const { status, message } = this.describe(exception);
    if (res.headersSent) return;
    res.status(status).json({ success: false, message });
  }

  private describe(exception: unknown): { status: number; message: string } {
    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      const raw = typeof body === 'string' ? body : (body as { message?: string | string[] }).message;
      return {
        status: exception.getStatus(),
        message: Array.isArray(raw) ? raw.join('; ') : (raw ?? exception.message),
      };
    }
    // Errors raised by Express itself, e.g. malformed JSON or an oversized body.
    const status = (exception as { status?: unknown } | null)?.status;
    if (status === 413) return { status, message: 'Request body is too large' };
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return { status, message: 'The request could not be read' };
    }
    // Only the name and code are logged: Prisma messages can contain student data.
    const e = exception as { name?: string; code?: string; stack?: string } | null;
    const frames = e?.stack?.split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 8).join('\n');
    this.logger.error(`Unhandled ${e?.name ?? 'error'} ${e?.code ?? ''}`, frames);
    return { status: 500, message: 'Something went wrong. Please try again.' };
  }
}
