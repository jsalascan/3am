I fixed the billing problems in `src/`, and the README interface is unchanged. All 9 tests pass (the original one plus 8 new regression tests). I did not commit anything.

**Before you deploy:** the old code can already have charged customers wrongly, so check production data first. Run these against the live SQLite file:
- Duplicate invoices: `SELECT subscriptionId, period, COUNT(*) FROM invoices GROUP BY 1, 2 HAVING COUNT(*) > 1`. The old code had no idempotency key and no guard against both servers running the cron, so this can happen. Reconcile any hits with the provider; the code can't undo charges.
- Declined cards: the old code never checked `status`, so a declined charge may have been recorded as an invoice. Compare against the provider.

**What was wrong and what I changed**

- **Double charges (the most serious).** Both servers ran the cron and each charged every due subscription. Charges now carry `idempotencyKey: subscription:<id>:<period>`, and the period is advanced with a conditional `UPDATE`, so only one server records the invoice and sends the email. Covered by a test that runs two instances on one file.
- **Declined cards were treated as paid.** A `declined` result now marks the subscription `past_due` and records no invoice or email, as the README describes.
- **One network error stopped the whole run.** Each subscription is now handled separately. A failed one stays due and is retried on later days with the same idempotency key. `runDaily` still throws at the end if anything failed, so cron alerts.
- **Month-end drift.** `addMonth` overflowed (Jan 31 became Mar 3). It now keeps the anchor day and clamps: Jan 31 → Feb 28 → Mar 31.
- **Invalid dates accepted.** `subscribe` now rejects `2026-02-30`, and it validates the email format.
- **One bad email blocked every later job.** A failing job went straight back to the front of the queue, so it was retried forever and nothing behind it ran. Failed jobs now back off, and after 5 attempts they are marked `failed`. Jobs left `running` by a crashed worker are picked up again after a 5-minute lease.
- **Existing databases.** Added a `user_version` migration so the new job columns are added to the current production file. It runs under a write lock, so the two servers can't both migrate.
- **Smaller fixes.** `cancel` no longer overwrites the whole row, and `invoices` is wrapped rather than passed unbound.

**Behaviour changes to know about**
- Overdue subscriptions are now charged the next day (`nextDate <= today`) instead of being skipped forever. Each run charges at most one period per subscription.
- Jobs can now be `failed`, a new status.
- A job running longer than 5 minutes may be run a second time, so a customer could get a duplicate email in that case.

**Not addressed**
- Nothing here is verified against the real provider or mail server, only against fakes that follow `docs/provider.md`.
- Shared SQLite over a network filesystem is a risk; I left the journal mode alone.
- I couldn't run git commands for the last check: approval for git was blocked in this session, so I couldn't stash and re-run the new tests against the original code. I did that check earlier, before editing the test helpers: 7 of the new tests failed on the original code, and the upgrade test passed as intended.

**Tests:** `test/regressions.test.mjs`. Run with `npm test`. Tested on Node 24.14, which meets the `>=22.13` requirement.
