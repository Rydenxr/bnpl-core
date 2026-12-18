import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import { ENV, type Env } from '../config/env';
import type { CheckResult } from './health.types';

@Injectable()
export class PostgresHealth implements OnModuleDestroy {
  private readonly pool: Pool;

  constructor(@Inject(ENV) env: Env) {
    this.pool = new Pool({
      connectionString: env.DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 2_000,
      query_timeout: 2_000,
      idleTimeoutMillis: 30_000,
    });
    // Sin listener, un error en un cliente idle emite un 'error' no manejado y tumba el proceso.
    this.pool.on('error', () => undefined);
  }

  async check(): Promise<CheckResult> {
    const startedAt = performance.now();
    try {
      await this.pool.query('SELECT 1');
      return { status: 'up', latencyMs: Math.round(performance.now() - startedAt) };
    } catch (error) {
      return {
        status: 'down',
        latencyMs: Math.round(performance.now() - startedAt),
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
