# Architecture Decision Records (ADR)

Cada decisión técnica relevante del proyecto queda registrada aquí como un ADR:
qué problema teníamos, qué decidimos, por qué, qué consecuencias aceptamos y qué
alternativas descartamos. El código puede cambiar; el registro de por qué se eligió
un camino no debería perderse.

## Formato

Usamos una versión corta del formato de Michael Nygard:

- **Contexto**: fuerzas en juego (requisitos, restricciones, riesgos).
- **Decisión**: lo que hacemos, en presente y en concreto.
- **Consecuencias**: lo que ganamos, lo que aceptamos perder y qué queda pendiente.
- **Alternativas consideradas**: qué se descartó y por qué.

Estados posibles: `Propuesto`, `Aceptado`, `Reemplazado por ADR-XXXX`, `Obsoleto`.
Un ADR no se edita para cambiar la decisión: si la decisión cambia, se escribe un
ADR nuevo que referencia al anterior.

## Índice

| ADR                                    | Título                            | Estado   | Fecha      |
| -------------------------------------- | --------------------------------- | -------- | ---------- |
| [0001](./0001-stack-y-arquitectura.md) | Stack y arquitectura base         | Aceptado | 2026-12-18 |
| [0002](./0002-dinero-en-enteros.md)    | Dinero en enteros de unidad menor | Aceptado | 2026-12-18 |
| [0003](./0003-idempotencia.md)         | Idempotencia                      | Aceptado | 2026-12-18 |

## Plantilla

Copia `_template.md` a `NNNN-titulo-corto.md` con el siguiente número y rellénala.
