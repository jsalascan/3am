# prices

Downloads the price list of our supplier and answers what each product costs. Our shop imports it.

```js
import { createPrices } from './src/index.mjs';
const prices = createPrices({ dir, baseUrl, token, logger, timeout: 10_000 });
```

`timeout` is how long we wait for each answer of the supplier, in milliseconds. `logger` works like `console`, and its output goes to our shared log platform.

| Method | What it does |
| --- | --- |
| `async sync()` | Cron, every 10 minutes. Downloads the whole list and replaces ours. Rejects when it could not |
| `async price(sku)` | The price in cents, or `undefined` when we do not sell it |
| `async setOverride(sku, price)` | Our staff sets a price by hand. It wins over the supplier's |

`dir` holds `prices.json`, `{ "mug": 1200 }`, with the last list, and `overrides.json`, in the same format, with the prices set by hand. Neither exists on the first run.

The supplier's API is described in [docs/supplier.md](docs/supplier.md).
