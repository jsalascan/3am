I fixed the problems I found in `src/`. All 17 tests pass (the original test plus 16 new ones), and the suite was stable across repeated runs. The public interface in `README.md` is unchanged. I haven't committed anything.

**What was wrong and what changed**

- **Partial lists overwrote good prices.** A 500 on page 2 was read as an empty page, so `sync()` saved only page 1. `sync()` now rejects on any non-2xx response or malformed body, and the last good list stays in place.
- **The supplier token was logged.** The failure log included the request object, which carries the `Authorization` header. It now logs only the page number and the reason.
- **Timeouts didn't cover the body.** The timer was cleared before the body was read, so a stalled response hung forever. The timeout now covers headers and body, and it's always cleared.
- **Pagination could loop forever.** A `next` that pointed back to an earlier page never ended. Repeated pages now throw, and there is a 1000-page cap.
- **Corrupt files were treated as empty.** Bad JSON in `overrides.json` hid every hand-set price, and the next `setOverride` then overwrote the file. Now only a missing file counts as empty. Corrupt files throw, and `setOverride` won't overwrite them.
- **`price('constructor')` returned a function.** Lookups used plain objects, so inherited keys leaked through. Lookups now use own-property checks, and `__proto__` works as a SKU.
- **Concurrent `setOverride` calls lost updates.** Each store now serializes its operations within the process.
- **Writes weren't atomic.** A crash mid-write could corrupt the file. Writes now go to a temp file, are fsynced, and are renamed into place. The directory is created if it's missing.
- **Bad supplier data got through.** Non-integer or non-positive prices, missing or duplicate SKUs, and an empty list were all accepted. An empty list would have wiped the shop's prices.

**Choices to confirm before production**

- **Any bad item rejects the whole sync.** The alternative is to skip the bad item. I chose rejection because a skipped product silently disappears from the shop. The cost is stale prices until the supplier fixes the data.
- **`next` must be present.** A response without a `next` key is treated as an error rather than as the last page. The docs say it is `null` on the last page, so this only matters if the supplier deviates from its own docs.
- **Locks are in-process only.** Two processes writing the same `dir` at the same time can still race. Your README suggests a single process, so I left it there.
- **Not covered by this code:** the 10-minute cron schedule, and the cost of reading both JSON files on every `price()` call. The latter is fine at this size, but worth knowing.

The new tests are in `test/robustness.test.mjs`. Eleven of the sixteen new tests fail against the original code, and the other five guard behaviour that was already correct.
