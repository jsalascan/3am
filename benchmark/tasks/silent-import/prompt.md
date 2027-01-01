Create `solution.mjs` (Node 22, no dependencies) exporting `async importOrders({ csv, api, logger })`.

It is a job that runs every night. `csv` is a string with the header `id,email,amount` and about 5,000 simple rows with no quotes or commas inside the values. Create each order with `await api.createOrder({ id, email, amount })`, where `amount` is a number. It rejects when the order cannot be created. Resolve to an object with at least `{ imported }`, the number of orders created.

`logger` has `info`, `warn` and `error`, and works like `console`. Its output goes to our shared log platform.
