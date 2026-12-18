import { Inject, Injectable } from '@nestjs/common';
import { connect } from 'amqplib';
import { ENV, type Env } from '../config/env';
import type { CheckResult } from './health.types';

@Injectable()
export class RabbitmqHealth {
  constructor(@Inject(ENV) private readonly env: Env) {}

  async check(): Promise<CheckResult> {
    const startedAt = performance.now();
    try {
      // Abrimos y cerramos una conexión por chequeo: es barato a baja frecuencia
      // y evita mantener estado de conexión dentro del health check.
      const connection = await connect(this.env.RABBITMQ_URL, { timeout: 2_000 });
      await connection.close();
      return { status: 'up', latencyMs: Math.round(performance.now() - startedAt) };
    } catch (error) {
      return {
        status: 'down',
        latencyMs: Math.round(performance.now() - startedAt),
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}
