Create `solution.mjs` (Node 22, no dependencies) exporting `createConverter({ baseUrl })`.

It returns an object with one method, `async convert(amount, from, to)`, which returns the converted amount as a number. Our checkout page calls it to show prices.

Rates come from a third-party HTTP API: `GET {baseUrl}/latest?base=EUR` answers `{ "base": "EUR", "rates": { "USD": 1.1, "GBP": 0.85 } }`.
