import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { PostgresHealth } from './postgres.health';
import { RabbitmqHealth } from './rabbitmq.health';

@Module({
  controllers: [HealthController],
  providers: [PostgresHealth, RabbitmqHealth],
})
export class HealthModule {}
