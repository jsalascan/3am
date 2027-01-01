I fixed the problems I found in `src/`, and the interface in `README.md` is unchanged. All 18 tests pass: your 2 and 16 new ones in `test/failures.test.mjs`. The 16 new ones all fail on the original code. Nothing is committed.

**What was wrong**

| Problem | Effect | Now |
| --- | --- | --- |
| Stock was read, then written after the charge | Both servers could sell the same last unit | Units are reserved atomically before charging |
| Repeating a checkout for a cart made a new order | Double charge | One order per cart, with an idempotency key on the charge |
| A network error or mail failure marked the order `failed` | Customer charged, order shown as failed | Network errors leave it `pending`; mail errors don't affect the order |
| A refund webhook added stock again, including the one from your own Refund button | Inflated stock | Units return only once |
| A late `charge.succeeded` set a refunded order back to `paid` | Order could be refunded again | Ignored |
| Double-clicking Refund | Two refund calls to the provider | One refund |
| The sweep never asked the provider, and never returned stock | Paid orders cancelled, stock lost | It checks for a charge first and returns the units |
| One mail failure stopped the whole sweep | Nothing after it got cancelled | Failed mails are queued and retried |
| Raw errors went to the shared log | Customer data could leak | Only the error code or name is logged |

If money arrives for an order that was already cancelled, it is now **refunded automatically**. The order stays cancelled.

**Check before tomorrow**
1. **Existing data:** if the database has orders written by the old code, don't deploy yet. Old `pending` orders never reserved stock, so cancelling them would add units you don't have. Stop both servers, then reconcile those orders and the stock counts. Old `failed` orders may also have been charged.
2. **Webhook signatures:** nothing in `src/` verifies them. Whatever receives the HTTP request must do that before calling `handleWebhook`, or anyone could mark orders paid.
3. **Web page:** `checkout` can now return `pending`, or `cancelled` or `refunded` for an old cart. Don't show those as paid. Retrying a `pending` cart must reuse its `cartId`.
4. **Shared SQLite file:** if the two servers reach it over a network filesystem such as NFS, SQLite's locking may not work, and these fixes depend on it.

A server crash in the middle of sending a mail can still lose that one mail.

To check the new tests against the old code, I temporarily replaced `src/index.mjs` with the original logic, ran them and restored it, because copying or stashing the code needed approval.
