# shop

Orders, payments and stock for our online shop. Runs on two servers that share one SQLite file.

```js
import { createShop } from './src/index.mjs';
const shop = createShop({ file, gateway, mailer, logger, now });
```

`now()` returns milliseconds. `logger` works like `console`, and its output goes to our shared log platform.

| Method | What it does |
| --- | --- |
| `addProduct({ sku, price, stock })` | Adds a product. Prices are in cents |
| `stock(sku)` | Units left to sell |
| `async checkout({ cartId, sku, qty, email })` | Turns a cart into an order and charges it. Returns `{ orderId, status }`. Rejects when the card is declined or there is not enough stock. The web page makes a new `cartId` after a decline |
| `getOrder(orderId)` | `{ id, cartId, sku, qty, amount, email, status, chargeId }` |
| `async refund(orderId)` | The "Refund" button in the back office. Gives the money back and returns the units to stock |
| `async handleWebhook(event)` | Receives the events of the payment provider |
| `async sweep()` | Cron, every 5 minutes. Cancels orders that have been pending for more than 30 minutes, returns their units to stock and tells the customer |

An order is `pending`, `paid`, `failed`, `cancelled` or `refunded`.

The payment provider is described in [docs/provider.md](docs/provider.md).
