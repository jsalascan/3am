I reviewed `src/`, fixed the problems I found, and kept the README interface unchanged. All 12 tests pass (the original plus 11 new ones). The changes are uncommitted in the working tree. I haven't tested against the real payment provider or the production database.

## What was wrong and what changed

1. **Declined cards were recorded as paid.** `runDaily` ignored `status`, so it wrote an invoice and advanced the date. Now a declined charge records nothing, keeps the date, and sets the subscription to `past_due`, as the README describes.
2. **Possible double charges across the two servers.** The charge had no idempotency key, and the check-then-write had no lock. Each charge now sends `idempotencyKey: subscription-<id>-<period>`. The invoice, the date advance, and the email job are written in one `BEGIN IMMEDIATE` transaction, and that transaction re-checks that the date hasn't already moved.
3. **Cancel could be undone by a run.** `cancel` and the billing run wrote whole rows from stale reads, so a cancel during a run could roll the date back. Both now update only the column they own.
4. **One network error stopped the whole run.** Each subscription is now handled separately. The failed one keeps its date and is retried the next day with the same key. The run still throws at the end so cron reports the failure.
5. **Missed days were never billed.** `dueOn` used `=`, so it now uses `<=` to catch up.
6. **Month-end drift.** Jan 31 used to become Mar 3, then Apr 3. Dates are now computed from the anchor day and clamped to the month length: Jan 31 → Feb 28 → Mar 31.
7. **Poison jobs blocked the queue.** A job with a bad address or unknown type was requeued at the head forever. Failed jobs now back off (1 min, doubling, capped at 1 hour) and are marked `failed` after 8 attempts. Unknown types are marked failed immediately.
8. **Impossible start dates were accepted.** `2026-02-31` now throws.

The `jobs` table gets two new columns (`attempts`, `runAfter`). `openDb` adds them when they're missing, so it works on the existing production file.

## Before you deploy

- **Deploy both servers together.** The old daily code still double-charges, so one server on the old code will reintroduce the bug.
- **Check for existing damage.** Declined charges were recorded as invoices in the past. Any double charges from the race are also still in the data. Reconcile these against the provider before go-live, since the fix doesn't touch existing rows.
- **Subscriptions whose start date is in the past** will be charged on the next run.
- **Jobs stuck in `running`** after a crash are not recovered. A job that crashes mid-send stays stuck, and nothing re-queues it.
- **Watch for `failed` jobs.** After 8 attempts the customer's invoice email is never sent. Nothing alerts on this yet.

## Not verified

- I tested on Node 24.14. `package.json` says `>=22.13`, and I didn't test on 22.x.
- The idempotency behaviour is what `docs/provider.md` says. I haven't confirmed it with the provider.
- The two-server test runs two instances in one process against one file. It's a real shared-file test, but it isn't two separate processes.
