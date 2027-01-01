I fixed six problems in `src/`, and the public interface in `README.md` is unchanged. All 10 tests pass on Node v24.14.1, the only version I ran. The changes are uncommitted.

**What was wrong and what changed**

1. **Double charges.** Both servers run `runDaily`, and nothing stopped them charging the same subscription. The charge now sends `idempotencyKey: subscription-<id>-<period>`. Both servers use the same key, so the provider returns the first result. The invoice insert and the date advance happen in one `BEGIN IMMEDIATE` transaction, and an existing invoice for the period is skipped.
2. **Declined cards were treated as paid.** A `declined` result recorded an invoice and moved the date forward. Now the subscription becomes `past_due`, with no invoice and no date change, so charging stops as the README describes.
3. **One failure stopped the whole run.** A `network_error` aborted the loop and skipped the remaining subscriptions. Each subscription is now charged independently. `runDaily` still throws at the end if any charge failed, so cron sees the failure. The query is now `nextDate <= today`, so a failed or missed day is retried the next morning with the same key.
4. **Wrong month arithmetic.** `addMonth` used `setUTCMonth`, so Jan 31 became Mar 3. It now clamps to the anchor day (Jan 31 → Feb 28 → Mar 31) and uses the stored `anchorDay`.
5. **Invalid dates accepted.** `2026-02-30` passed the regex. `subscribe` now checks that the date exists.
6. **Poison jobs blocked the queue.** A job that always failed (such as a bad address) was retried first forever. Jobs now get up to 5 attempts, then move to `failed`. A job left `running` by a crash is taken again after a 10-minute lock. The schema migration adds `attempts` and `lockedAt` to the existing `jobs` table. I tested that against a database with the old schema.

**Before deploying, check production data**

- **Drifted `nextDate` values.** Subscriptions created before this fix may already have a wrong `nextDate`, for example a Mar 3 date where the anchor is the 31st. The code does not repair them. Look for rows where the day of `nextDate` differs from `anchorDay`, other than a legitimate month-end clamp.
- **Duplicate charges already made.** I could not check production, so look for duplicate `(subscriptionId, period)` rows in `invoices`. I did not add a unique index, because duplicates would make startup fail. The code now checks for an existing invoice instead.
- **Cron alerting.** `runDaily` now throws when any charge fails. Make sure that exit is monitored.

**Known limits, not fixed**

- A `cancel` that arrives while a charge is in flight can still be charged once.
- The invoice email is at-least-once. If a worker crashes after sending and before marking the job done, the email can be sent twice.
- A `past_due` subscription cannot be reactivated through the API. Support has to change the row directly.

**Verification limits**

- I ran the new tests against the original code, but the test file imports `isValidDate`, which the old code lacks, so the file failed to load. That is not a clean comparison, so I can't say which individual tests would have caught each bug.
- The README says Node `>=22.13`. I only ran the tests on v24.14.1.
