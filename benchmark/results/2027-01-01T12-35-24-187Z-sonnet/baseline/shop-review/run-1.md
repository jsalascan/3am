I fixed the problems I found in `src/`, and the methods in `README.md` are unchanged. All 9 tests pass: the 2 existing ones and 7 new ones in `test/failures.test.mjs`, which run two shop instances on one database file with a fake gateway and mailer.

**What was wrong**
- **Overselling:** simultaneous checkouts could sell the same units. Stock is now reserved before the card is charged.
- **Double charges and refunds:** a double submit could create two orders and charge twice, and provider calls had no idempotency keys.
- **Charged customers marked as failed:** a mail outage or a lost network reply marked the order `failed`. Now only a declined card does that.
- **Cancelling paid orders:** the sweep never asked the provider whether a pending order had been charged. It does now, and a charge that arrives after cancellation is refunded.
- **Webhooks:** repeated or out-of-order events could add stock twice or turn a refunded order back into `paid`.
- **Mail outage in the sweep:** one failed mail stopped the whole run. Unsent mail is now queued and retried.
- **Logs:** full error objects went to the shared log platform. Only the error code or name is logged now.

**Check before you deploy**
1. **`pending` from checkout:** after a network error, `checkout` now returns `status: 'pending'` instead of rejecting. The web page should show "processing", not "paid", and keep the same `cartId` if it retries.
2. **Webhook signatures:** `handleWebhook` trusts whatever it receives. Make sure your HTTP layer verifies the provider's signature, or anyone could mark orders paid. It should also return an error when `handleWebhook` rejects, so the provider redelivers.
3. **Existing data:** if the production database already holds orders from the old code, check the `pending` and `failed` ones first. Old `pending` orders never reserved stock, so cancelling them would add units you don't have. Some `failed` orders may have been charged.
4. **Shared SQLite file:** if the two servers reach it over a network filesystem such as NFS or SMB, file locking may not work, and these protections depend on it. My tests only ran on a local disk.
5. **Provider behavior:** I assumed two simultaneous charge calls with the same idempotency key produce one charge. `docs/provider.md` only describes a second call returning the first result, so confirm this.

One smaller limit remains: if a server crashes in the middle of sending a mail, that mail is lost.

Nothing is committed yet. The changes include a new file, `src/orders.mjs`, which holds the order state changes, and a new `mails` table that is created automatically.
