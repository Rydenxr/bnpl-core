import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/app-config.module';
import { HealthModule } from './health/health.module';
import { TelemetryModule } from './telemetry/telemetry.module';

@Module({
  imports: [AppConfigModule, HealthModule, TelemetryModule],
})
export class AppModule {}
