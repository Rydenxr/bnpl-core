import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module';
import type { LivenessResponse, ReadinessResponse } from '../src/health/health.types';
import { PostgresHealth } from '../src/health/postgres.health';
import { RabbitmqHealth } from '../src/health/rabbitmq.health';

describe('Health (e2e)', () => {
  let app: INestApplication;

  const postgres = {
    check: vi.fn(),
    onModuleDestroy: vi.fn(),
  };

  const rabbitmq = {
    check: vi.fn(),
  };

  const server = (): Server => app.getHttpServer() as Server;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PostgresHealth)
      .useValue(postgres)
      .overrideProvider(RabbitmqHealth)
      .useValue(rabbitmq)
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  beforeEach(() => {
    vi.resetAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health/live responde 200 sin consultar dependencias', async () => {
    const res = await request(server()).get('/health/live').expect(200);
    const body = res.body as LivenessResponse;

    expect(body).toEqual({ status: 'ok' });
    expect(postgres.check).not.toHaveBeenCalled();
    expect(rabbitmq.check).not.toHaveBeenCalled();
  });

  it('GET /health/ready responde 200 cuando todas las dependencias están arriba', async () => {
    postgres.check.mockResolvedValue({ status: 'up', latencyMs: 3 });
    rabbitmq.check.mockResolvedValue({ status: 'up', latencyMs: 5 });

    const res = await request(server()).get('/health/ready').expect(200);
    const body = res.body as ReadinessResponse;

    expect(body).toEqual({
      status: 'ok',
      checks: {
        postgres: { status: 'up', latencyMs: 3 },
        rabbitmq: { status: 'up', latencyMs: 5 },
      },
    });
  });

  it('GET /health/ready responde 503 si una dependencia está caída', async () => {
    postgres.check.mockResolvedValue({ status: 'up', latencyMs: 3 });
    rabbitmq.check.mockResolvedValue({
      status: 'down',
      latencyMs: 2001,
      error: 'connect ECONNREFUSED',
    });

    const res = await request(server()).get('/health/ready').expect(503);
    const body = res.body as ReadinessResponse;

    expect(body.status).toBe('unavailable');
    expect(body.checks.rabbitmq.status).toBe('down');
    expect(body.checks.rabbitmq.error).toBe('connect ECONNREFUSED');
  });
});
