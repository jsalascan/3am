# Payment provider

`await gateway.charge({ subscriptionId, amount, idempotencyKey })` returns `{ chargeId, status }`, where `status` is `succeeded` or `declined`. Nothing is charged when it is `declined`.

`idempotencyKey` is an optional string. A second call with the same key returns the first result.

It rejects with the code `network_error` when the connection fails.

Mailer: `await mailer.send({ to, subject })` rejects when the address is not valid or the mail server is down.
