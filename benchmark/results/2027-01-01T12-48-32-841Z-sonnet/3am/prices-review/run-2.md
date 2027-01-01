I fixed all the failures I reproduced in `src/`, and the interface in `README.md` is unchanged. The 11 new tests in `test/failures.test.mjs` failed before the fix and pass now, as does the existing test. Line numbers below refer to the original code.

```
PAGED   supplier.mjs:11  a failed request writes the token to the shared log
PAGED   supplier.mjs:9   an HTTP 500 replaces the price list with an empty one, and sync succeeds
PAGED   supplier.mjs:22  an answer missing items or next is accepted; a repeating next is followed
PAGED   index.mjs:15     an empty list from the supplier wipes ours
PAGED   supplier.mjs:8   a response body that stalls hangs sync past the timeout
PAGED   index.mjs:14     one null row fails the whole sync
PAGED   index.mjs:25     two prices set by hand at once: one is lost
PAGED   store.mjs:8      a damaged overrides file reads as empty, so the next override erases the rest
PAGED   store.mjs:13     a crash during a write leaves half a file, losing the prices set by hand
```

Behavior changes to know before you deploy:
- **Invalid rows:** a row whose price isn't a positive whole number keeps that product's last good price and logs a warning. A new product with an invalid price isn't listed.
- **Damaged files:** `price()` and `setOverride()` now reject with the file path instead of quietly ignoring the file. `sync()` rewrites `prices.json`, but `overrides.json` has to be repaired by hand.
- **Rejected syncs:** a bad or empty answer makes `sync()` reject and keeps the last list. The next cron run is the retry.

If the old code has already run anywhere that feeds the shared log platform, rotate the supplier token.

**9 would have woken you up.**

Still possible: two *processes* calling `setOverride` on the same `dir` can lose one, since I only serialized calls within a process.
A shortened but well-formed list from the supplier still replaces yours; I added no size threshold.
There's still no method to remove a hand-set price, so undoing one means editing `overrides.json`.
