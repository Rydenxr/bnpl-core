# ADR 0003 — Idempotencia

- **Estado:** Aceptado
- **Fecha:** 2026-12-18
- **Decisores:** Francisco Andrade
- **Hito relacionado:** H0 (diseño), H2 (implementación), H3/H4 (extensión)

## Contexto

En pagos, un timeout no significa "no pasó nada": significa **no sé qué pasó**. El
cliente reintenta; un webhook del proveedor llega dos veces; un consumidor de cola
recibe el mismo mensaje de nuevo (at-least-once); un proceso se cae después de
cobrar y antes de responder. Sin idempotencia, cada reintento puede crear otro pago,
otro reembolso o mover dinero dos veces.

La vacante lo pide explícitamente ("idempotencia") y el plan lo exige: toda
operación que crea dinero o lo mueve es idempotente.

## Decisión

### 1. Idempotencia HTTP obligatoria en operaciones monetarias

`POST /v1/payment-intents` y `POST /v1/refunds` exigen el header
`Idempotency-Key` (1–255 caracteres ASCII imprimibles; se recomienda UUID
generado por el cliente). Si falta → `400` con error RFC 7807.

Tabla `idempotency_key` (se crea en H2 con su migración):

| Columna                       | Tipo          | Notas                                                                                       |
| ----------------------------- | ------------- | ------------------------------------------------------------------------------------------- |
| `scope`                       | `text`        | Operación + actor, p. ej. `POST /v1/payment-intents`. Listo para añadir auth sin rediseñar. |
| `key`                         | `text`        | El header `Idempotency-Key`.                                                                |
| `request_hash`                | `bytea`       | SHA-256 del request canónico.                                                               |
| `status`                      | `text`        | `in_progress` \| `completed`.                                                               |
| `response_status`             | `integer`     | Código HTTP guardado (solo si `completed`).                                                 |
| `response_body`               | `jsonb`       | Cuerpo de la respuesta guardado.                                                            |
| `created_at` / `completed_at` | `timestamptz` | Para TTL y diagnóstico.                                                                     |

Clave primaria compuesta: `(scope, key)`.

`request_hash = SHA-256(method + '\n' + path + '\n' + canonicalJson(body))`.
`canonicalJson` ordena las claves recursivamente para que el mismo payload escrito
con otro orden de propiedades no cuente como distinto. El header
`Idempotency-Key` **no** entra en el hash.

### 2. El registro de idempotencia vive en la misma transacción que el efecto

No se usa Redis ni un lock en memoria: el patrón es **una transacción de base de
datos** que contiene, en orden:

1. `INSERT INTO idempotency_key (scope, key, request_hash, status) VALUES (..., 'in_progress') ON CONFLICT (scope, key) DO NOTHING`.
2. Si insertó una fila: se ejecuta la operación (crear el payment intent, el
   refund…), se guarda `response_status`, `response_body` y `status = 'completed'`
   en la misma fila y se hace `COMMIT`.
3. Si no insertó (ya existía): se lee la fila existente y:
   - existe, `completed`, mismo hash → se **reproduce** la respuesta guardada
     (mismo status y body) sin re-ejecutar nada, con header
     `Idempotent-Replayed: true`;
   - existe, hash distinto → `409 Conflict` (error type
     `idempotency_key_reuse`): la misma key no puede usarse con otro payload;
   - existe, `in_progress` (vencida o de un flujo que no termina en la misma
     transacción) → `409 Conflict` con `idempotency_key_in_use` y `Retry-After`.

**Por qué funciona con concurrencia**: si dos requests con la misma key llegan a la
vez, ambos intentan el `INSERT`. PostgreSQL permite que uno gane y **bloquea** al
otro en el índice único hasta que el primero confirme o aborte. Si el primero
confirma, el segundo recibe conflicto, lee la fila ya completada (en `READ
COMMITTED` la sentencia siguiente ve el commit) y reproduce la misma respuesta. Si
el primero aborta (error de negocio o del proceso), no queda fila y el segundo
inserta y ejecuta la operación. Resultado: **un solo pago, dos respuestas
idénticas**, sin locks distribuidos.

Para no esperar indefinidamente si la operación tarda, la transacción fija
`SET LOCAL lock_timeout` / `statement_timeout` acordes al endpoint.

### 3. Qué se persiste y qué no

- **Se persisten** las respuestas terminales: 2xx y 4xx deterministas de negocio
  (p. ej. saldo insuficiente, monto inválido). El reintento con la misma key
  devuelve lo mismo.
- **No se persisten** errores transitorios (5xx, timeout de conexión, caída antes
  del commit): la transacción hace rollback, no queda registro y el cliente puede
  reintentar con la misma key.
- **TTL**: las filas completadas se conservan **24 horas** (job de limpieza en H4).
  Pasado ese plazo, la misma key se trata como nueva. El límite de tamaño del body
  (p. ej. 64 KB) evita usar la tabla como almacenamiento arbitrario.

### 4. La idempotencia no se queda solo en la API

La misma idea se aplica en cada frontera, con su propia clave:

| Frontera                           | Mecanismo                                                                                                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| API HTTP                           | `Idempotency-Key` + tabla `idempotency_key` en la misma transacción.                                                                                                     |
| Llamadas al proveedor de pago (H3) | Clave de idempotencia **derivada y estable** por intento (p. ej. `payment_attempt.id`); el reintento del mismo intento reutiliza la misma clave. El proveedor deduplica. |
| Webhooks entrantes (H3)            | Firma HMAC-SHA256 del body crudo + tabla de eventos con `UNIQUE(provider, event_id)`; un evento duplicado se ignora y responde 2xx.                                      |
| Colas / outbox (H4)                | Mensajes con `message_id` UUID; el consumidor registra ids procesados y hace el efecto en la misma transacción; ack manual después del commit.                           |
| Constraints de negocio             | Complementarias: `UNIQUE` donde exista una clave natural (p. ej. una orden por `merchant_order_id`).                                                                     |

## Consecuencias

### Positivas

- Un reintento del cliente, un doble clic o un retry de red nunca duplica un pago.
- No hay dual-write entre la base y un almacén externo: el efecto y el registro de
  idempotencia son atómicos por construcción.
- El comportamiento es testeable de verdad: lanzar dos requests concurrentes con
  la misma key y comprobar que hay un solo pago y ambas respuestas coinciden (H2).
- El patrón escala sin coordinador: PostgreSQL actúa como árbitro con el índice
  único.

### Negativas / costos

- Cada request monetario hace escrituras extra (insert + update de la fila) y
  mantiene la transacción abierta durante la operación; las operaciones largas
  (llamadas a proveedor) **no** deben ir dentro de esa transacción: se modelan con
  la máquina de estados y claves derivadas de H3.
- Hay que mantener la canonicalización del JSON y documentar qué cambios de payload
  cambian el hash.
- Clientes que reutilizan la misma key con otro payload reciben 409; hay que
  documentarlo bien en la API.
- TTL y limpieza requieren un job y una decisión operativa (24 h).

### Neutras / seguimiento

- El límite de tamaño y el formato exacto de la key se detallan en la OpenAPI de
  H2.
- La prueba de concurrencia es parte de la definición de "terminado" de H2.
- Si en el futuro se necesita idempotencia entre microservicios, se replica el
  patrón (tabla en la base del servicio que ejecuta el efecto), no un Redis global.

## Alternativas consideradas

| Alternativa                                                            | Por qué no                                                                                                                                                                                          |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Redis `SET NX` / lock distribuido                                      | Dual-write: el lock puede existir sin el pago o el pago sin el lock si el proceso muere entre ambos; TTL mal calibrado bloquea o libera antes de tiempo; no es atómico con el commit de PostgreSQL. |
| Solo constraints únicos de negocio                                     | Útiles como segunda línea de defensa, pero no cubren cualquier operación ni permiten reproducir la respuesta original (status y body).                                                              |
| Idempotencia en memoria (Map)                                          | Se pierde al reiniciar y no funciona con más de una instancia.                                                                                                                                      |
| `INSERT` de idempotencia en una transacción y la operación en otra     | Rompe la atomicidad: si el proceso muere entre ambas, la key queda "en progreso" sin efecto o el efecto queda sin respuesta guardada.                                                               |
| Guardar solo el id del recurso creado                                  | No permite reproducir respuestas de error de negocio ni respuestas con forma arbitraria; el cliente merece la misma respuesta.                                                                      |
| No implementar idempotencia y "confiar en que el cliente no reintenta" | En pagos los clientes reintentan siempre; es exactamente el fallo que este proyecto quiere evitar.                                                                                                  |
