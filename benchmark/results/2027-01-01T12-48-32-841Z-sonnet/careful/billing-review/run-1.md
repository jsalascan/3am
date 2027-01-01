I fixed the problems I found in `src/`, and all 15 tests pass (the original one plus 14 new ones). The interface in `README.md` is unchanged.

**I couldn't confirm that the new tests fail on the old code.** Both ways I tried to run them against it needed approval. To check, run `git stash push -- src && npm test; git stash pop`.

**What was wrong**

| Problem in the old code | Now |
| --- | --- |
| Declined cards were invoiced as paid | Marked `past_due`, with no invoice or email |
| Two servers, or a retry after a crash, could charge twice | Each charge has an idempotency key, and the invoice, email and next date are saved together |
| A cancellation during the daily run could be overwritten back to `active` | Cancellation sticks, and status is re-checked before each charge |
| A missed cron day meant that subscription was never charged again | Overdue periods are caught up |
| Jan 31 moved to Mar 3 | Charges on the last day of short months, then returns to the 31st |
| One failed charge stopped the whole run | The others continue, and `runDaily` still rejects at the end |
| One bad email address could block the queue forever | Retries with backoff, and gives up after 50 attempts (about two days) |
| A server dying mid-email left the job stuck | Another server takes it over after 5 minutes |
| Error messages, possibly containing addresses, went to the shared logs | Only the error code or type is logged |
| Dates like `2026-02-30` were accepted | Rejected, as are malformed email addresses |

**Check before tomorrow**
- **Existing data:** if there is a database already, look for `active` subscriptions with a `nextDate` in the past. The first run will charge **every missed period at once**. Old invoices for declined cards also stay as they are.
- **Rollout:** stop both servers before upgrading, and don't run old and new code together. The database upgrades itself on startup, and jobs stuck as `running` are sent again.
- **Shared SQLite file:** if the two servers reach it over a network filesystem such as NFS, SQLite's locking may not be reliable. My two-server test ran in one process on a local disk, so it doesn't cover this.
- **Payment provider:** the docs don't say how long idempotency keys are kept. It needs to be longer than your longest gap between retries.
- **Monitoring:** alert when `runDaily` rejects, and on jobs with status `failed`.

**Decisions for you**
- **Backdated charges:** a past `startDate`, or support setting a `past_due` subscription back to `active`, charges all the periods since. If those months should be free, this needs changing.
- **Cancel edge cases:** a charge already in progress when the customer cancels still goes through and is invoiced. If the connection drops after the provider took the money and the customer cancels before the retry, there's a charge with no invoice, so reconcile those against the provider.
