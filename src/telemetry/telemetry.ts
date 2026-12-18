import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-proto';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { defaultResource, resourceFromAttributes } from '@opentelemetry/resources';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions';

let sdk: NodeSDK | undefined;

export interface TelemetryOptions {
  serviceName: string;
  otlpEndpoint: string;
  serviceVersion?: string;
  /** Cada cuánto se envían las métricas al collector. */
  metricExportIntervalMs?: number;
}

export function startTelemetry(options: TelemetryOptions): void {
  if (sdk) return;

  const baseUrl = options.otlpEndpoint.replace(/\/+$/, '');
  const resource = defaultResource().merge(
    resourceFromAttributes({
      [ATTR_SERVICE_NAME]: options.serviceName,
      [ATTR_SERVICE_VERSION]: options.serviceVersion ?? '0.1.0',
    }),
  );

  const traceExporter = new OTLPTraceExporter({ url: `${baseUrl}/v1/traces` });
  const metricReader = new PeriodicExportingMetricReader({
    exporter: new OTLPMetricExporter({ url: `${baseUrl}/v1/metrics` }),
    exportIntervalMillis: options.metricExportIntervalMs ?? 10_000,
  });

  const instance = new NodeSDK({
    resource,
    traceExporter,
    metricReaders: [metricReader],
    instrumentations: [
      getNodeAutoInstrumentations({
        // fs/dns/net generan muchísimo ruido para poco valor en este servicio.
        '@opentelemetry/instrumentation-fs': { enabled: false },
        '@opentelemetry/instrumentation-dns': { enabled: false },
        '@opentelemetry/instrumentation-net': { enabled: false },
      }),
    ],
  });

  instance.start();
  sdk = instance;
}

export async function shutdownTelemetry(): Promise<void> {
  const current = sdk;
  sdk = undefined;
  if (current) {
    await current.shutdown();
  }
}
