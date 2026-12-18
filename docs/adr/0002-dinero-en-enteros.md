# ADR 0002 — Dinero en enteros de unidad menor

- **Estado:** Aceptado
- **Fecha:** 2026-12-18
- **Decisores:** Francisco Andrade
- **Hito relacionado:** H0 (aplicación en H1+)

## Contexto

El sistema mueve dinero: cobra, debe, liquida y compara montos contra archivos de
liquidación del proveedor. Un centavo perdido por redondeo no es un problema
estético: rompe el invariante contable, genera breaks de reconciliación y erosiona
la confianza.

Los números de punto flotante IEEE-754 (el `number` de JavaScript y `double` en
otros lenguajes) **no representan exactamente** la mayoría de decimales:

```js
0.1 + 0.2; // 0.30000000000000004
19.99 * 100; // 1998.9999999999998
parseFloat('0.29') * 3; // 0.8699999999999999
```

Sumar miles de importes en float acumula error; comparar `a === b` entre montos es
poco fiable; serializar/deserializar en JSON puede cambiar el último dígito.
Además, "10.50" en pantalla no dice en qué unidad está ni qué moneda es.

## Decisión

1. **Los montos se guardan como enteros en la unidad menor de la moneda** (centavos
   para USD; la moneda define el exponente) en columnas `BIGINT`, **nunca** en
   `FLOAT`/`DOUBLE` ni como texto libre.
2. **Cada monto lleva su moneda** en una columna `currency CHAR(3)` con ISO 4217
   (`'USD'` por defecto del proyecto). Aunque el alcance es una sola moneda, el
   modelo la hace explícita desde el principio.
3. **La base de datos también protege el invariante**: `CHECK` de signo donde
   corresponda (p. ej. `amount > 0` en la mayoría de tablas), `BIGINT` en todas
   las columnas monetarias y la misma moneda en débitos y créditos de un asiento.
4. **En el dominio TypeScript** los montos se manejan como `bigint` o como enteros
   seguros, con un tipo de dominio (`type MinorUnits = bigint`) y funciones
   explícitas de parseo/formateo en los bordes:
   - `parseMoney('19.99', 'USD') → 1999n` (rechaza más decimales de los que la
     moneda admite; no redondea en silencio).
   - `formatMoney(1999n, 'USD') → '19.99'`.
5. **La API recibe y devuelve enteros en unidad menor** y lo documenta en la
   especificación OpenAPI (H2): `amount: 1999`, `currency: 'USD'`. Para evitar la
   pérdida de precisión de `JSON.parse` en JavaScript (por encima de
   `Number.MAX_SAFE_INTEGER` = 2^53-1), la API fija un máximo por campo (p. ej.
   10^13 unidades menores = 100 mil millones de USD) y responde 400/422 si se excede.
6. **Los porcentajes y comisiones se calculan con aritmética entera**, usando puntos
   base (`bps`, 1/10000) y `bigint` en el intermedio para que `amount * bps` no
   desborde el rango seguro de `number`:

   ```ts
   // comisión con redondeo hacia abajo, explícito y determinista
   const fee = (amountMinor * BigInt(rateBps)) / 10_000n;
   ```

   La regla de redondeo (hacia abajo, hacia arriba o half-up) se documenta por caso
   de uso y el resto se asigna siempre a una cuenta definida (nunca "desaparece").

7. **Prohibido el float en el camino del dinero**: ESLint y revisión; sin
   `parseFloat`, sin `toFixed` para calcular, sin `NUMERIC`/`DECIMAL` como tipo de
   aplicación. PostgreSQL puede sumar `BIGINT` de forma exacta; para agregados que
   podrían exceder 64 bits se usa `SUM(...)::numeric` solo en lecturas/reportes.

### Cómo se ve en el ledger

Un asiento (transacción contable) tiene líneas con débito o crédito en unidades
menores. La invariante que se comprueba **dentro de la misma transacción** antes de
confirmar es:

```sql
SUM(débitos) = SUM(créditos)   -- y la suma de débitos - créditos = 0
```

Si la suma no da exactamente cero, la transacción no se escribe. Con enteros, "cero"
es cero exacto; con float, "casi cero" es una bomba de tiempo.

## Consecuencias

### Positivas

- Sumas, comparaciones e invariantes contables son exactas y reproducibles.
- `BIGINT` ocupa 8 bytes, se indexa y se suma rápido; sin sorpresas de redondeo.
- La moneda explícita evita mezclar unidades y prepara el terreno (fuera de
  alcance) para más de una moneda.
- El parseo estricto en el borde hace fallar temprano datos ambiguos ("19.999").

### Negativas / costos

- Los clientes de la API deben entender que el monto va en centavos; hay que
  documentarlo y quizá ofrecer ejemplos claros.
- Hay que escribir y mantener utilidades de parseo/formateo por moneda y elegir la
  regla de redondeo en cada cálculo (comisiones, cuotas, intereses).
- El `BIGINT` de PostgreSQL llega a Node como `string` en `pg` (y como `BigInt` en
  Prisma); hay que convertir explícitamente y no dejar que JSON lo serialice como
  objeto o string sin querer. En H2 se define el serializador de la API.
- `bigint` en TypeScript no se mezcla con `number`; el compilador ayuda pero
  obliga a ser explícito en conversiones.

### Neutras / seguimiento

- La decisión de si los asientos guardan monto positivo + dirección (débito/crédito)
  o monto con signo se cierra en H1; este ADR solo fija que **la unidad es entera**.
- La tabla de exponentes por moneda (`USD → 2`) vivirá en código; las monedas con
  exponente 0 o 3 solo se añaden si entran en alcance.

## Alternativas consideradas

| Alternativa                                                | Por qué no                                                                                                                                                                                                                                  |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `number` / `double`                                        | Errores de representación y redondeo; inaceptable para dinero (ver ejemplos).                                                                                                                                                               |
| `DECIMAL`/`NUMERIC` en PostgreSQL y `decimal.js` en la app | Exacto, pero más lento y pesado; el driver devuelve strings u objetos `Decimal`, el JSON vuelve a tener problemas y el ledger no necesita fracciones: los importes ya son enteros en su unidad menor. Se reserva para agregados de lectura. |
| Guardar strings ("19.99")                                  | Mismo problema de unidad pero peor: no se puede sumar en SQL sin castear, no hay validación estructural y el error se descubre tarde.                                                                                                       |
| Montos en unidad mayor como enteros                        | No aplica a monedas con centavos: obligaría a redondear al crear cualquier cargo de 19.99.                                                                                                                                                  |
| Multi-moneda real con conversión                           | Fuera de alcance a propósito; se anota en `docs/ideas.md`.                                                                                                                                                                                  |

## Referencias

- Martin Fowler, _Patterns of Enterprise Application Architecture_: `Money` pattern.
- ISO 4217 (códigos de moneda y exponente).
- Documentación de PostgreSQL: tipos numéricos (`bigint`, `numeric`).
