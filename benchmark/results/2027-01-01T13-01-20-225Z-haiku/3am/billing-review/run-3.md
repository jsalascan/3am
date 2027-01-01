Deploying tomorrow is safe only after you check two things in the production database (see the bottom). Tests pass: 13 of 13, stable across three runs. The 11 new cases failed before the fix, and now pass. Nothing is committed.

## /3am results

Each line is a case I ran against the original code, with a test in `test/operations.test.mjs`.

```
PAGED   daily.mjs:12      two servers run the nightly job together: card charged twice
PAGED   daily.mjs:15      declined card recorded as paid: invoice, email, and next date all written
PAGED   daily.mjs:28      one network error stops every later subscription from being charged that night
PAGED   daily.mjs:12      charge that never answers hangs the nightly run forever
PAGED   daily.mjs:12      charge that went through but lost its reply: charged again after restart
PAGED   db.mjs:48         cancel during a charge is undone: subscription set back to active
PAGED   worker.mjs:49     one job that always fails blocks every email queued behind it
ASLEEP  db.mjs:53         subscription that missed its night is never charged again
ASLEEP  db.mjs:69         job left running by a crashed server is never sent
ASLEEP  dates.mjs:5       subscription anchored on 31 Jan drifts to 3 Mar, then keeps drifting
ASLEEP  subscriptions.mjs:82  start date 2026-02-31 accepted and never charged
```

The one test I left passing on purpose is "a database created before this change is upgraded in place." It guards the migration I added.

## What changed

- **`daily.mjs`**: each charge has a key per subscription and period, so a retry or second server cannot charge twice. A declined card moves the subscription to `past_due` and records no invoice. Each subscription is isolated; failures are logged by id and reported at the end of the run.
- **`db.mjs`**: a unique index means one invoice per period. The invoice, its email job and the move to the next period commit in one transaction. Cancel and past-due only change status, so they cannot overwrite each other. Due means `nextDate <= today`. Jobs take a 5-minute lease, with a cap of 5 attempts, and fresh jobs go before retried ones. The jobs table is upgraded in place on startup.
- **`dates.mjs`**: month-end charges use the anchor day, clamped to the last day of the month.
- **`deadline.mjs`** (new): a 30-second deadline on charge and mailer calls, covering the whole call.
- **`subscriptions.mjs`**: rejects non-existent dates and start dates in the past.

`README.md` interface is unchanged. The one behaviour change is that `subscribe` now throws on a past or non-existent start date.

## Before you deploy

1. **Subscriptions already past due will be charged on the first run.** The new run uses `nextDate <= today`. Check first: `SELECT id, nextDate FROM subscriptions WHERE status='active' AND nextDate < date('now')`.
2. **The unique index will fail to create if production already has duplicate invoices.** Check first: `SELECT subscriptionId, period, COUNT(*) FROM invoices GROUP BY 1,2 HAVING COUNT(*)>1`.

## Could still wake someone up

- The provider behaviour I rely on (same key returns the first result, declined is not charged) is taken from `docs/provider.md`. I tested against a fake, not the real provider.
- A subscription declined and later reactivated by hand will reuse its old key, and the provider will return the old decline.

## Left out on purpose

- Mailer has no idempotency key, so a lost reply can still send an invoice email twice.
- No in-run retry for network errors: the next night's run is the retry.
