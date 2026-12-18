import { z } from 'zod';

/**
 * Esquema de variables de entorno. Se valida una sola vez al arrancar:
 * si algo falta o tiene formato inválido, el proceso no arranca.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  DATABASE_URL: z.url().default('postgresql://bnpl:bnpl@localhost:5432/bnpl'),
  RABBITMQ_URL: z.url().default('amqp://bnpl:bnpl@localhost:5672'),
  OTEL_SERVICE_NAME: z.string().min(1).default('bnpl-core-api'),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.url().default('http://localhost:4318'),
});

export type Env = z.infer<typeof envSchema>;

/** Token de inyección de dependencias para la configuración validada. */
export const ENV = Symbol('ENV');

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Configuración de entorno inválida:\n${issues}`);
  }
  return result.data;
}
