import { describe, expect, it } from 'vitest';
import { loadEnv } from './env';

describe('loadEnv', () => {
  it('usa valores por defecto cuando no hay variables definidas', () => {
    const env = loadEnv({});
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.DATABASE_URL).toBe('postgresql://bnpl:bnpl@localhost:5432/bnpl');
    expect(env.RABBITMQ_URL).toBe('amqp://bnpl:bnpl@localhost:5672');
  });

  it('coacciona PORT a número', () => {
    const env = loadEnv({ PORT: '8080' });
    expect(env.PORT).toBe(8080);
  });

  it('rechaza variables inválidas con un mensaje que nombra cada problema', () => {
    expect(() => loadEnv({ PORT: 'abc', DATABASE_URL: 'no-es-una-url' })).toThrowError(
      /PORT:.*\n.*DATABASE_URL:/,
    );
  });

  it('rechaza puertos fuera de rango', () => {
    expect(() => loadEnv({ PORT: '70000' })).toThrowError(/PORT:/);
  });
});
