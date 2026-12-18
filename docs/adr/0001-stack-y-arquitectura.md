# ADR 0001 — Stack y arquitectura base

- **Estado:** Aceptado
- **Fecha:** 2026-12-18
- **Decisores:** Francisco Andrade
- **Hito relacionado:** H0

## Contexto

El proyecto construye un núcleo de pagos BNPL en local para (1) demostrar y practicar
lo que pide la vacante de Sr. Backend Engineer (Node.js + NestJS con Express,
PostgreSQL, REST, colas, Docker), (2) aprender corrección financiera de verdad y
(3) poder contarlo en una entrevista con decisiones defendibles.

Restricciones:

- Un solo desarrollador, ~15 h/semana, 3-4 semanas, costo de infraestructura 0
  (solo local; sin cuentas cloud).
- El dinero no puede perderse ni duplicarse: importan la consistencia y la
  auditabilidad más que la cantidad de features.
- Tiene que ser fácil de correr y revisar por un evaluador (un `docker compose up`
  y un README claro).

## Decisión

### Stack

| Capa           | Elección                                                                                   | Versión local                                  |
| -------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| Lenguaje       | TypeScript estricto (`strict` + `noUncheckedIndexedAccess` + `noUnused*`)                  | 6.0.x                                          |
| Runtime        | Node.js                                                                                    | 24 (LTS)                                       |
| Framework HTTP | NestJS con adapter Express                                                                 | 12.x                                           |
| Base de datos  | PostgreSQL                                                                                 | 17-alpine                                      |
| Acceso a datos | Prisma para CRUD y migraciones SQL editables; SQL crudo para bloqueos y queries del ledger | —                                              |
| Colas          | RabbitMQ (management)                                                                      | 4.4                                            |
| Tests          | Vitest (+ SWC para metadata de decoradores), supertest, Testcontainers en H1               | 5.x                                            |
| Carga          | k6 (H5)                                                                                    | —                                              |
| Observabilidad | OpenTelemetry SDK → Collector OTLP → Prometheus → Grafana                                  | Collector 0.167, Prometheus 3.17, Grafana 13.4 |
| CI             | GitHub Actions (format, lint, typecheck, test, build)                                      | —                                              |
| Contenedores   | Docker Engine local + Compose; k3d en H6 (opcional)                                        | Compose v5                                     |

### Arquitectura

1. **Monolito modular**, no microservicios. Los módulos de dominio (payments, ledger,
   reconciliation, webhooks) viven en el mismo despliegue y comparten una sola base
   de datos. Las fronteras se cuidan por código y revisión, no por red.
2. **El núcleo transaccional es PostgreSQL.** Un cambio de estado de pago y sus
   asientos contables se confirman en la misma transacción ACID. No hay consistencia
   eventual entre el pago y el dinero.
3. **La asincronía va en los bordes** con patrón outbox (H4): el evento se escribe en
   una tabla dentro de la misma transacción que el cambio de estado, y un publicador
   lo envía a RabbitMQ. Los consumidores son idempotentes (dedupe por id del mensaje).
4. **Proceso API y worker separados** a partir de H4, compartiendo el mismo código y
   base de datos. NestJS permite arrancar un segundo entrypoint para el worker.
5. **SQL explícito para la integridad**: constraints, `UNIQUE` parciales, `CHECK`,
   `FOREIGN KEY` y migraciones SQL editadas a mano donde Prisma no llega
   (`SELECT ... FOR UPDATE`, advisory locks, vistas).
6. **Observabilidad desde el día uno**: trazas y métricas via OpenTelemetry; el
   collector es el único destino de la app, así cambiar de backend no toca el código.

### Por qué TypeScript 6 y no 7

Al momento de crear el repo, `typescript@latest` es 7.x (el compilador nativo),
pero `@nestjs/cli` 12 compila con la línea 6.0 y `typescript-eslint` 8.x declara
soporte hasta `<6.1.0`. Fijamos `~6.0.2` para que build, lint con tipos y CI sean
coherentes; se sube cuando todo el ecosistema lo soporte.

## Consecuencias

### Positivas

- Transacciones locales ACID para pago + ledger: el invariante de suma cero no
  depende de coordinación entre servicios.
- Un solo lenguaje y un solo repo: menor costo de desarrollo y despliegue.
- Stack alineado con el JD; el mismo código se empaqueta en distroless y corre en
  k3d (H6) sin reescritura.
- El collector desacopla la instrumentación del backend de observabilidad.

### Negativas / costos

- El monolito exige disciplina para no convertir los módulos en un montón de código
  acoplado; si crece, el camino de salida es separar el worker y luego módulos.
- Prisma no resuelve `FOR UPDATE` ni advisory locks de forma nativa: conviven
  migraciones de Prisma y SQL crudo, con el costo de mantener dos formas de acceso.
- Node.js + Express es mono-hilo: el performance se trabajará en H5 con pooling,
  queries indexadas y, si hace falta, escalado horizontal (el diseño stateless lo
  permite).
- NestJS aporta estructura pero su sistema de DI con decoradores necesita
  `reflect-metadata` + `emitDecoratorMetadata`; por eso Vitest usa SWC (esbuild no
  emite metadata de decoradores).

### Neutras / seguimiento

- La autenticación de usuarios/merchants queda fuera de alcance; la idempotencia
  incluye un campo `scope` para añadir identidad sin rediseñar la tabla.
- Evaluar en H5 si el pool de conexiones y los índices sostienen 200 rps / p95 150 ms.

## Alternativas consideradas

| Alternativa                                      | Por qué no                                                                                                                               |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Express/Fastify sin framework                    | Menos estructura para módulos, DI, configuración y testing; NestJS es lo que pide el JD.                                                 |
| Microservicios (payments, ledger, ... separados) | Transacciones distribuidas o saga para cada pago; costos operativos altos para un dev solo; problema equivocado para esta etapa.         |
| Go o Java                                        | Más rápido en bruto, pero el JD y el CV apuntan a Node.js/NestJS.                                                                        |
| TypeORM / Drizzle / Kysely en lugar de Prisma    | Prisma da migraciones + cliente tipado, y el SQL crudo cubre los casos de bloqueo. La decisión se revisa si Prisma estorba en el ledger. |
| Jest en lugar de Vitest                          | Vitest es más rápido en local/CI y el plan lo fijó; SWC resuelve la metadata de Nest.                                                    |
| Kafka en lugar de RabbitMQ                       | Sobredimensionado para el volumen local y el costo operativo; RabbitMQ cubre outbox, reintentos, DLQ y es fácil en Compose.              |
| Redis para idempotencia                          | No es atómico con el commit de PostgreSQL (ver ADR 0003).                                                                                |
