import 'reflect-metadata';
// Debe ir antes que cualquier import de Nest/Express/pg/amqplib: arranca el SDK de OTel
// y parchea las librerías cuando se cargan.
import './telemetry/register';

import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { loadEnv } from './config/env';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // Guarda el body crudo: lo necesitaremos para verificar firmas HMAC de webhooks (H3).
    rawBody: true,
  });

  // Hace que las señales (SIGTERM/SIGINT) disparen los hooks de cierre de Nest.
  app.enableShutdownHooks();

  await app.listen(env.PORT, '0.0.0.0');
  Logger.log(`API escuchando en http://localhost:${env.PORT}`, 'Bootstrap');
}

bootstrap().catch((error: unknown) => {
  Logger.error(
    'Fallo al arrancar la aplicación',
    error instanceof Error ? error.stack : String(error),
    'Bootstrap',
  );
  process.exitCode = 1;
});
