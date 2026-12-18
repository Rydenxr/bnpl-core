import { Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { shutdownTelemetry } from './telemetry';

@Injectable()
export class TelemetryLifecycle implements OnApplicationShutdown {
  async onApplicationShutdown(): Promise<void> {
    // Vacía y envía lo pendiente al collector antes de que el proceso termine.
    await shutdownTelemetry();
  }
}

@Module({
  providers: [TelemetryLifecycle],
})
export class TelemetryModule {}
