import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { allowedOrigins } from './modules/auth/session.config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api');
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