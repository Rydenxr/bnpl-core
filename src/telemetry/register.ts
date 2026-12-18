import { loadEnv } from '../config/env';
import { startTelemetry } from './telemetry';

// Carga .env si existe. Las variables ya presentes en el entorno tienen prioridad.
// En producción no hay .env: el ENOENT se ignora a propósito.
try {
  process.loadEnvFile();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
    throw error;
  }
}

const env = loadEnv();

// Este módulo se importa como PRIMER efecto secundario en main.ts, antes de Nest/Express.
startTelemetry({
  serviceName: env.OTEL_SERVICE_NAME,
  otlpEndpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
});
