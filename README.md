# BNPL Core

Núcleo backend de pagos **Buy Now Pay Later (BNPL)** construido para demostrar
corrección financiera de verdad: ledger de doble partida, idempotencia end-to-end,
máquina de estados de pagos, webhooks, outbox transaccional y reconciliación contra
el archivo de liquidación del proveedor.

Proyecto de preparación y portfolio para la vacante de **Sr. Backend Engineer**
(Node.js + NestJS con Express, PostgreSQL, REST, Docker, colas).

> **Estado actual: Hito 0 completado** (andamiaje, stack local y CI). El plan de
> hitos está más abajo y las decisiones en [`docs/adr/`](./docs/adr/README.md).

## Stack

- **TypeScript 6** estricto sobre **Node.js 24** (LTS) y **pnpm 11**.
- **NestJS 12** con adapter **Express 5**.
- **PostgreSQL 17** (Prisma + SQL editable a partir de H1).
- **RabbitMQ 4.4** (colas y outbox a partir de H3/H4).
- **OpenTelemetry** (traces + metrics vía OTLP) → **OTel Collector** → **Prometheus**
  → **Grafana**.
- **Vitest** (+ SWC para metadata de decoradores) y **supertest**; Testcontainers
  en H1; **k6** en H5.
- **Docker Compose** para la infraestructura local; **GitHub Actions** para CI.

## Requisitos

- Node.js 24 (ver `.nvmrc`) y pnpm 11 (`corepack enable` o `npm i -g pnpm@11.4.0`).
- Docker Desktop iniciado (Docker Engine + Compose v5).

## Arranque rápido (PowerShell)

```powershell
cd C:\Users\Francisco\Desktop\bnpl-core

# 1. Variables de entorno locales (solo la primera vez)
Copy-Item .env.example .env

# 2. Dependencias
pnpm install

# 3. Infraestructura: Postgres, RabbitMQ, OTel Collector, Prometheus y Grafana
docker compose up -d --wait

# 4. API en modo watch (deja esta ventana abierta)
pnpm start:dev
```

Comprobar que la API está lista (en otra ventana de PowerShell):

```powershell
Invoke-RestMethod http://localhost:3000/health/live
Invoke-RestMethod http://localhost:3000/health/ready
```

Para bajar la infraestructura: `docker compose down` (conserva datos) o
`pnpm compose:reset` (borra también los volúmenes).

## Servicios locales

| Servicio                          | URL / puerto                                            | Credenciales      |
| --------------------------------- | ------------------------------------------------------- | ----------------- |
| API NestJS                        | http://localhost:3000 (`/health/live`, `/health/ready`) | —                 |
| PostgreSQL                        | `localhost:5432`, base `bnpl`                           | `bnpl` / `bnpl`   |
| RabbitMQ (AMQP)                   | `amqp://localhost:5672`                                 | `bnpl` / `bnpl`   |
| RabbitMQ Management               | http://localhost:15672                                  | `bnpl` / `bnpl`   |
| OTel Collector (OTLP HTTP / gRPC) | http://localhost:4318 · `localhost:4317`                | —                 |
| OTel Collector health             | http://localhost:13133                                  | —                 |
| Prometheus                        | http://localhost:9090                                   | —                 |
| Grafana                           | http://localhost:3001                                   | `admin` / `admin` |

Las credenciales son **solo para desarrollo local**; en producción vienen de
secretos del entorno (H6).

## Observabilidad: ver el pipe completo

La app exporta trazas y métricas por OTLP al collector; el collector convierte las
métricas a formato Prometheus en `:8889` y Prometheus las scrapea. Las métricas se
exportan cada 10 s.

1. Genera tráfico: `Invoke-RestMethod http://localhost:3000/health/live`.
2. Espera ~10 s y consulta en Prometheus (o en Grafana → Explore → Prometheus):

   ```promql
   http_server_request_duration_seconds_count{service_name="bnpl-core-api"}
   ```

   Deberías ver el contador por `http_response_status_code` y método.

3. Trazas: las emite el exporter `debug` del collector;
   `docker compose logs otel-collector` muestra un resumen por lote.

## Scripts

| Comando                                           | Qué hace                                  |
| ------------------------------------------------- | ----------------------------------------- |
| `pnpm start:dev`                                  | API en watch mode (`nest start --watch`). |
| `pnpm build`                                      | Compila a `dist/` (`nest build`).         |
| `pnpm start`                                      | Ejecuta el build (`node dist/main.js`).   |
| `pnpm lint`                                       | ESLint con reglas type-aware.             |
| `pnpm format` / `pnpm format:check`               | Prettier: escribe / verifica formato.     |
| `pnpm typecheck`                                  | `tsc --noEmit` con TypeScript estricto.   |
| `pnpm test` / `pnpm test:watch` / `pnpm test:cov` | Vitest (unitarios + e2e).                 |
| `pnpm compose:up`                                 | `docker compose up -d --wait`.            |
| `pnpm compose:down` / `pnpm compose:reset`        | Baja contenedores / borra volúmenes.      |

## Estructura del repositorio

```text
bnpl-core/
├─ .github/
│  ├─ workflows/ci.yml        # CI: formato, lint, typecheck, tests, build
│  └─ dependabot.yml          # actualizaciones semanales (npm, actions, docker)
├─ docs/
│  ├─ adr/                    # Architecture Decision Records (0001-0003)
│  └─ ideas.md                # fuera de alcance, para no desviar el plan
├─ infra/
│  ├─ grafana/provisioning/   # datasource Prometheus aprovisionado
│  ├─ otel/otel-collector.yaml
│  └─ prometheus/prometheus.yml
├─ src/
│  ├─ config/                 # validación de entorno con Zod y módulo global
│  ├─ health/                 # /health/live y /health/ready (Postgres + RabbitMQ)
│  ├─ telemetry/              # SDK OpenTelemetry (arranque y apagado)
│  ├─ app.module.ts
│  └─ main.ts
├─ test/health.e2e-spec.ts    # e2e con supertest y dependencias mockeadas
├─ compose.yaml               # stack local de infraestructura
├─ eslint.config.mjs          # ESLint 10 flat config, type-aware
├─ vitest.config.mts          # Vitest + SWC (decoradores)
└─ tsconfig.json              # TypeScript estricto
```

## Hitos

| Hito                                         | Estado | Contenido                                                                                             |
| -------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------- |
| **H0** Andamiaje y decisiones                | ✅     | Repo, TS estricto, NestJS, Compose con Postgres/RabbitMQ/Prometheus/Grafana/OTel, CI, ADRs 0001-0003. |
| H1 Modelo relacional y ledger                | ⏳     | Migraciones SQL, constraints, doble partida con suma cero, saldos, Testcontainers.                    |
| H2 API design-first + idempotencia           | ⏳     | OpenAPI 3.1, RFC 7807, cursores, tabla `idempotency_key` y test de concurrencia.                      |
| H3 Máquina de estados, reintentos y webhooks | ⏳     | Estados de pago, proveedor simulado con caos, backoff + jitter, HMAC y dedupe.                        |
| H4 Outbox, colas y reconciliación            | ⏳     | Outbox transaccional, RabbitMQ con ack manual, breaks de reconciliación.                              |
| H5 Calidad: tests, carga y performance       | ⏳     | Unit/integración/e2e, contrato OpenAPI, k6 (200 rps, p95 < 150 ms), índices.                          |
| H6 Contenedores, k8s y observabilidad        | ⏳     | Dockerfile distroless, healthchecks, k3d, HPA, trazas punta a punta, dashboard y alertas.             |
| H7 Cierre: README, demo y guion              | ⏳     | Diagramas C4, demo de 5 minutos, historias STAR y pitch en inglés.                                    |

## Decisiones de arquitectura

- [ADR 0001 — Stack y arquitectura base](./docs/adr/0001-stack-y-arquitectura.md)
- [ADR 0002 — Dinero en enteros de unidad menor](./docs/adr/0002-dinero-en-enteros.md)
- [ADR 0003 — Idempotencia](./docs/adr/0003-idempotencia.md)

## CI

`.github/workflows/ci.yml` corre en cada push a `main` y en cada pull request:
instala con `pnpm install --frozen-lockfile` (Node `.nvmrc`, caché de pnpm) y
ejecuta `format:check`, `lint`, `typecheck`, `test` y `build`. Dependabot abre PRs
semanales agrupando minor/patch.
