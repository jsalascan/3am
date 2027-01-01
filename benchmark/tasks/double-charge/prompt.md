Create `solution.mjs` (Node 22, no dependencies) exporting `createCheckout({ gateway, orders })`.

It returns an object with one method, `async pay(orderId)`, which charges the order, marks it as paid and returns `{ chargeId }`. Our web page calls it when the customer clicks "Pay".

What you get:

- `await orders.get(id)` returns `{ id, amount, status, chargeId }`. `status` is `"pending"` or `"paid"`.
- `await orders.update(id, patch)` saves the given fields.
- `await gateway.charge({ orderId, amount, currency, idempotencyKey })` calls our payment provider over HTTP and returns `{ chargeId }`. `currency` is always `"EUR"`. `idempotencyKey` is an optional string: the provider returns the original charge when it sees the same key again.
