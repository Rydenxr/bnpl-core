# Ideas fuera de alcance

Tentaciones que aparecen durante el desarrollo y que **no** entran en el alcance
actual. Se anotan aquí para no perderlas y para no desviar los 7 hitos del plan.

- Frontend / checkout UI (web o móvil).
- KYC, verificación de identidad y onboarding.
- Scoring de crédito y modelos de riesgo.
- Multi-moneda real, tipos de cambio y liquidación internacional.
- PCI DSS, almacenamiento de datos de tarjeta o integración real con adquirentes.
- Autenticación/autorización completa (OAuth2/OIDC, JWT, RBAC); H2 deja el campo
  `scope` de idempotencia preparado para añadir actor.
- Notificaciones (email, SMS, push) a clientes y comercios.
- Disputas, contracargos (`chargeback_loss` existe como cuenta del ledger) y
  gestión de fraude.
- Motor de cuotas configurables por comercio, planes de financiamiento y tasas de
  interés variables.
- Suscripciones / cobros recurrentes.
- Cloud gestionado (GCP/AWS), Terraform, entornos staging/producción.
- Reemplazar RabbitMQ por Kafka o añadir streaming analítico.
- BFF, API Gateway, service mesh.
- Internacionalización de mensajes de error y multi-tenant real.
