I reviewed `src/`, fixed the problems I found, and kept the interface in `README.md` unchanged. All 12 tests pass on Node 24.14.1; the existing test is unchanged and I added 11 more. Nothing is committed.

**What was wrong and what changed**

- **Declined cards were recorded as paid.** The gateway's `declined` status was ignored, so an invoice was written and the date advanced. Now a decline marks the subscription `past_due`, creates no invoice, sends no email, and keeps the due date.
- **Charges could be duplicated.** No idempotency key was sent. Each charge now uses `subscription-<id>-<period>`, so retries and the second server get the first result back.
- **Both servers could charge the same subscription.** Both run `runDaily` every morning. The invoice, the date advance, and the email job are now written in one transaction, with a unique index on `(subscriptionId, period)`. The second server's write is a no-op.
- **One network error stopped the whole run.** Each subscription is now handled separately. Failures stay due and are retried on the next run. If any failed, `runDaily` throws at the end, so cron reports it.
- **Month-end dates drifted.** `setUTCMonth` turned Jan 31 + 1 month into Mar 3. Dates are now clamped to the last day of the month and return to the anchor day afterwards (Jan 31 → Feb 28 → Mar 31).
- **Cancel could be undone.** `cancel` wrote back a stale row, and billing ignored cancellations made after the due list was loaded. `cancel` now only updates the status, and each subscription is re-read before it is charged.
- **The worker retried forever.** A bad address or a job with an unknown type blocked the queue. Jobs now back off and are marked `failed` after 6 attempts, and unknown types fail immediately. A job left `running` after a crash is reclaimed after a 5-minute lease.
- **Invalid dates were accepted.** `subscribe` now rejects dates like `2026-02-30` and empty emails.
- **Existing databases:** startup adds the new job columns to an existing file, and a test covers opening an old-format database.

**Before deploying tomorrow**

- The unique index creation fails at startup if the production database already has two invoices for the same subscription and period, which the old race could have caused. Check with `SELECT subscriptionId, period, COUNT(*) FROM invoices GROUP BY 1, 2 HAVING COUNT(*) > 1;`.
- Declined charges were recorded as invoices and their dates advanced under the old code. Those customers need reconciling by hand. Subscriptions with drifted dates will keep their current `nextDate` and use the anchor day from then on.

**Residual risks I did not fix**

- A cancel that lands in the few milliseconds between the re-read and the gateway call can still be charged. Closing that fully needs a status check inside the provider.
- A job that runs longer than 5 minutes can be delivered twice, so the customer may get a second invoice email.
- The provider docs don't describe refunds, and I didn't add any.
