# billing

Monthly subscriptions and the invoices that go with them. Runs on two servers that share one SQLite file.

```js
import { createBilling } from './src/index.mjs';
const billing = createBilling({ file, gateway, mailer, logger, now });
```

`now()` returns milliseconds and every date is UTC. `logger` works like `console`, and its output goes to our shared log platform.

| Method | What it does |
| --- | --- |
| `subscribe({ email, price, startDate })` | Starts a subscription and returns its id. `price` is in cents and `startDate` looks like `2026-01-31`. That is the first day we charge, and then once a month |
| `getSubscription(id)` | `{ id, email, price, anchorDay, nextDate, status }` |
| `cancel(id)` | The customer leaves. We never charge them again |
| `async runDaily()` | Cron, every morning, on both servers. Charges the subscriptions that are due, and queues an email with the invoice |
| `invoices(subscriptionId)` | `[{ id, subscriptionId, period, amount, chargeId }]`, where `period` is the date that was due |
| `async work()` | Each server calls it in a loop. Does one job from the queue and returns `true`, or `false` when there is nothing to do. A job takes a few seconds |

A subscription is `active`, `past_due` (the card was declined, and we stop charging until support sorts it out) or `cancelled`.

The payment provider is described in [docs/provider.md](docs/provider.md).
