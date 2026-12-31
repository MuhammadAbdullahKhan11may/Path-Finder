import { setTimeout as wait } from 'node:timers/promises';
import {
  BadGatewayException,
  GatewayTimeoutException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenAI, type Interactions } from '@google/genai';

const MAX_ATTEMPTS = 2;

/** What we read from an SDK error. Its message is never used: it can echo the prompt. */
interface GeminiError {
  name?: string;
  status?: number;
  headers?: Headers;
  body?: unknown;
  cause?: { name?: string };
}

export interface GeminiRequest {
  systemInstruction: string;
  input: string | Interactions.Step[];
  maxOutputTokens: number;
  /** When set, Gemini is asked for JSON matching this JSON Schema. */
  jsonSchema?: Record<string, unknown>;
}

@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);
  private readonly client?: GoogleGenAI;
  readonly model: string;
  /** `totalMs` covers both attempts and the wait between them. Tests shorten these. */
  readonly limits = { attemptMs: 45_000, totalMs: 90_000, retryDelayMs: 2_000 };

  constructor(config: ConfigService) {
    const apiKey = config.get<string>('GEMINI_API_KEY')?.trim();
    this.model = config.get<string>('GEMINI_MODEL')?.trim() || 'gemini-3.6-flash';
    if (apiKey) this.client = new GoogleGenAI({ apiKey });
    else this.logger.warn('GEMINI_API_KEY is not set: AI endpoints will answer 503');
  }

  /** Tries once more after a temporary failure, if there is still time. */
  async generate(request: GeminiRequest): Promise<string> {
    if (!this.client) throw new ServiceUnavailableException('The AI service is not configured yet');
    const deadline = Date.now() + this.limits.totalMs;
    for (let attempt = 1; ; attempt++) {
      // Aborting closes the connection, so a timed-out attempt never keeps running beside the next one.
      const signal = AbortSignal.timeout(Math.max(1, Math.min(this.limits.attemptMs, deadline - Date.now())));
      try {
        return await this.attempt(this.client, request, signal);
      } catch (e) {
        const delay = Math.max(this.limits.retryDelayMs, this.retryAfterMs(e));
        const retry = attempt < MAX_ATTEMPTS && this.isTemporary(e, signal.aborted) && Date.now() + delay < deadline;
        if (!retry) throw this.toHttpError(e, signal.aborted);
        const { name, status } = e as GeminiError;
        this.logger.warn(`Gemini attempt ${attempt} failed: ${name}, status ${status ?? 'none'}. Retrying in ${delay} ms`);
        await wait(delay);
      }
    }
  }

  private async attempt(
    client: GoogleGenAI,
    { systemInstruction, input, maxOutputTokens, jsonSchema }: GeminiRequest,
    signal: AbortSignal,
  ): Promise<string> {
    const interaction = await client.interactions.create(
      {
        model: this.model,
        system_instruction: systemInstruction,
        input,
        generation_config: { max_output_tokens: maxOutputTokens, thinking_level: 'low' },
        ...(jsonSchema && {
          response_format: { type: 'text', mime_type: 'application/json', schema: jsonSchema },
        }),
        // Student data must not be kept in Google's interaction history.
        store: false,
      },
      // The SDK ignores its own `timeout` when given a signal, and generate() does the retrying.
      { maxRetries: 0, signal },
    );
    const text = interaction.output_text?.trim();
    if (interaction.status !== 'completed' || !text) {
      this.logger.warn(`Gemini gave no usable answer (status: ${interaction.status})`);
      throw new BadGatewayException('The AI service gave an incomplete answer. Please try again.');
    }
    return text;
  }

  /** Timeouts, dropped connections, 429 and 5xx. Bad keys, models and requests would only fail again. */
  private isTemporary(e: unknown, timedOut: boolean): boolean {
    if (e instanceof HttpException) return false;
    const { name, status, cause } = (e ?? {}) as GeminiError;
    if (status) return status === 429 || status >= 500;
    return timedOut || /timeout/i.test(name ?? '') || cause?.name === 'ConnectionError';
  }

  /** How long Google asked us to wait, from the Retry-After header or the error's retryDelay; otherwise 0. */
  private retryAfterMs(e: unknown): number {
    const { headers, body } = (e ?? {}) as GeminiError;
    const header = headers?.get?.('retry-after');
    if (header) {
      const ms = /^\d+$/.test(header.trim()) ? Number(header) * 1000 : Date.parse(header) - Date.now();
      if (ms > 0) return ms;
    }
    const seconds = typeof body === 'string' && /"retryDelay"\s*:\s*"([\d.]+)s"/.exec(body)?.[1];
    return Number(seconds) * 1000 || 0;
  }

  private toHttpError(e: unknown, timedOut: boolean): HttpException {
    if (e instanceof HttpException) return e;
    const { name, status } = (e ?? {}) as GeminiError;
    // The message is not logged: it can echo the prompt, which holds student data.
    this.logger.error(`Gemini request failed: ${name ?? 'error'}, status ${status ?? 'none'}, model ${this.model}`);
    if (timedOut || /timeout/i.test(name ?? '')) {
      return new GatewayTimeoutException('The AI service took too long to answer. Please try again.');
    }
    if (status === 429 || status === 503) {
      return new ServiceUnavailableException('The AI service is busy right now. Please try again in a minute.');
    }
    return new BadGatewayException('The AI service is unavailable right now. Please try again.');
  }
}
