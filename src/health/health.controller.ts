import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { LivenessResponse, ReadinessResponse } from './health.types';
import { PostgresHealth } from './postgres.health';
import { RabbitmqHealth } from './rabbitmq.health';

@Controller('health')
export class HealthController {
  constructor(
    private readonly postgres: PostgresHealth,
    private readonly rabbitmq: RabbitmqHealth,
  ) {}

  /** Liveness: ¿el proceso está vivo? No toca dependencias. */
  @Get('live')
  live(): LivenessResponse {
    return { status: 'ok' };
  }

  /** Readiness: ¿puede atender tráfico? Verifica las dependencias críticas. */
  @Get('ready')
  async ready(@Res({ passthrough: true }) res: Response): Promise<ReadinessResponse> {
    const [postgres, rabbitmq] = await Promise.all([this.postgres.check(), this.rabbitmq.check()]);
    const ok = postgres.status === 'up' && rabbitmq.status === 'up';

    res.status(ok ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    return { status: ok ? 'ok' : 'unavailable', checks: { postgres, rabbitmq } };
  }
}
