The `/3am` run is done. I found 11 problems that would page someone, fixed all of them in `src/`, and the suite now has 12 passing tests. I did not commit anything.

```
PAGED   supplier.mjs:22-23   a failed page (e.g. 500) ends the download early and the short list replaces ours
PAGED   index.mjs:12-15      a reply that is not a price list (e.g. `{}`) or an empty list replaces ours
PAGED   supplier.mjs:58      a failed request logs the whole request, including the bearer token
PAGED   supplier.mjs:55-56   the timeout is cleared before the body is read, so a stalled reply hangs forever
PAGED   supplier.mjs:22-23   a `next` that points back loops forever, growing memory and hammering the supplier
PAGED   store.mjs:7-9        a corrupt overrides.json reads as empty, silently dropping every hand price
PAGED   store.mjs:7-9        a corrupt prices.json reads as empty, so every price is undefined
PAGED   index.mjs:23-27      two setOverride calls at once can lose one of the prices
PAGED   index.mjs:20-21      price('constructor') returns a function, not undefined (unlikely SKU, cheap fix)
PAGED   index.mjs:14         one row with a string or zero price goes into the list unchanged
UNTESTED store.mjs:13       a crash in the middle of writing prices.json can leave it half-written
```

I wrote the 11 tests first and confirmed each one failed on the old code for the stated reason. The two that could hang on the old code (the stalled reply and the looping `next`) have a 5-second per-test deadline.

**Fixes**
- **Supplier:** every page must have an `items` array and a `next` that is `null` or a larger page number. A non-2xx status is an error. Bad rows are skipped with a warning that names the SKU. The timeout now covers reading the body. The log carries the page and the cause, never the request.
- **Sync:** an empty result is rejected, so the last good list stays.
- **Store:** writes go to a temp file in the same folder, are fsynced, then renamed over the old file. Reads return `{}` only when the file is missing. A corrupt file is an error.
- **Index:** lookups use `Object.hasOwn`, and the list is built without a prototype. Hand-price writes run one after another.

The interface in `README.md` is unchanged. Three behaviours differ from before, and you should know about them:
- `price()` now rejects when a JSON file is corrupt. Before, it answered `undefined`.
- `sync()` rejects on an empty list, and skips rows whose price is not a positive integer. A price of 0 is skipped, to match `setOverride`.
- Hand-price writes are serialised within one process. Two processes writing the same `overrides.json` can still race.

**Left out on purpose**
- **Retries:** not added. The list is replaced whole and the cron runs every 10 minutes, so a failed sync simply runs again.
- **Overlapping syncs:** not guarded. Each one writes a complete list, and the last write wins.

**Could still wake someone**
- The crash-during-write case has no test, because it needs a fault injected inside the store. The rename-based write is checked by reading only.
- A supplier that sends bad rows every day will show up as warnings in the log, not as a failure. Watch for the `Supplier row skipped` lines.

Eleven of the twelve cases would have paged someone.
