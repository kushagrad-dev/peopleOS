import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { AppModule } from './app.module';
import { allowedOrigins } from './modules/auth/session.config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });

  app.setGlobalPrefix('api');
  if (process.env.TRUST_WEB_PROXY === 'true') app.getHttpAdapter().getInstance().set('trust proxy', 1);
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  app.enableShutdownHooks();
  // Request metadata only: never log query strings, tokens, bodies or employee data.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const id = randomUUID();
    const started = Date.now();
    res.setHeader('X-Request-Id', id);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    res.on('finish', () => {
      if (process.env.NODE_ENV !== 'test') console.log(JSON.stringify({
        event: 'http_request', requestId: id, method: req.method, route: req.route?.path ?? 'unmatched',
        status: res.statusCode, durationMs: Date.now() - started,
      }));
    });
    next();
  });
  const origins = allowedOrigins();
  if (process.env.NODE_ENV === 'production' && (!origins.length || origins.some((origin) => !origin.startsWith('https://')))) {
    throw new Error('Configure HTTPS FRONTEND_ORIGINS for production');
  }
  app.enableCors({ origin: origins, credentials: true });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  await app.listen(process.env.PORT ?? 3000);
}

bootstrap();