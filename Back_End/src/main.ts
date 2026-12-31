import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { AllExceptionsFilter } from './common/all-exceptions.filter.js';
import { trustProxySetting } from './common/env.js';
import { SafeInputPipe } from './common/safe-input.pipe.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule);
const config = app.get(ConfigService);
const isProduction = config.get<string>('NODE_ENV') === 'production';

app.disable('x-powered-by');
app.use(helmet());

// Decides whether X-Forwarded-For is believed when requests are counted per address.
const trustProxy = trustProxySetting(config.get<string>('TRUST_PROXY'));
app.set('trust proxy', trustProxy);
if (isProduction && trustProxy === false) {
  new Logger('Startup').warn('TRUST_PROXY is not set. Behind a proxy, all students would share one address for rate limits.');
}

app.setGlobalPrefix('api');
app.useGlobalPipes(new SafeInputPipe(), new ValidationPipe({ whitelist: true, transform: true }));
app.useGlobalFilters(new AllExceptionsFilter());
app.enableShutdownHooks();

const extraOrigins = config
  .get<string>('CORS_ORIGINS', '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
app.enableCors({
  // In production only the listed sites: not localhost, and not "null" (pages opened from disk).
  origin: isProduction
    ? extraOrigins.filter((origin) => origin !== 'null')
    : [/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/, ...extraOrigins],
  methods: ['GET', 'POST', 'PUT'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});

await app.listen(config.get<string>('PORT', '3000'));
