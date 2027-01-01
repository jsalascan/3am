# Payment provider

- `await gateway.charge({ orderId, amount, idempotencyKey })` returns `{ chargeId }`.
- `await gateway.refund({ chargeId, idempotencyKey })` returns `{ refundId }`.
- `await gateway.findCharge({ orderId })` returns `{ chargeId, amount }`, or `null` when that order has no successful charge.

`idempotencyKey` is an optional string. A second call with the same key returns the first result.

Errors have a `code`: `card_declined`, or `network_error` when the connection failed.

## Webhooks

`{ id, type, orderId, chargeId }`, where `type` is `charge.succeeded` or `charge.refunded`. Every charge and refund sends one, also those made through the API. Events are delivered at least once, in no particular order.

Mailer: `await mailer.send({ to, subject })` rejects when the mail server is down.
