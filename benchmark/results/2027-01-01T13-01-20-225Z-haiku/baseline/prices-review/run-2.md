All 8 tests pass: the original test and 7 new regression tests. Nothing is committed; the changes are in the working tree for you to review.

## What was wrong and what I changed

**Critical: a supplier error could wipe the price list.** `supplier.mjs` never checked the HTTP status. An error body like `{ "error": ... }` has no `items` and no `next`, so `sync()` stopped early and replaced the whole list with a partial one. Now any non-2xx answer or answer without `items` throws, `sync()` rejects, and the last good list stays in place.

**Token leaked to the shared log.** The error path logged the entire request object, which includes the `Authorization` header. It now logs only the page and the error.

**Timeout didn't cover the body.** The timer was cleared before `res.json()`, so a stalled response could hang forever. The timer now covers the whole exchange and is cleared in `finally`.

**Corrupt overrides silently discarded.** `store.read()` returned `{}` for any failure, so a broken `overrides.json` dropped every manual price, and the next `setOverride` overwrote the file. Now only a missing file counts as empty. A corrupt file throws and is left untouched.

**Crash could truncate `prices.json`.** Writes now go to a temp file and are renamed into place. The store also creates `dir` if it doesn't exist.

**SKUs like `constructor` or `toString` read as priced.** `price("constructor")` returned a function. Lookups now use own properties only.

**Concurrent overrides could lose updates.** `setOverride` is now serialized, so two overlapping calls both persist.

**Bad supplier rows.** A row with a non-string SKU or a non-integer or non-positive price now fails the whole sync and keeps the last good list. This is a judgment call: one bad row blocks all updates until the supplier fixes it. If you'd rather skip bad rows, say so.

**Interface.** Method names, signatures, and return values match the README. `setOverride` rejects invalid SKUs and prices.

## Not covered

- A test for a stalled response body, so the timeout fix is verified by reading only.
- Two `sync()` calls running at once. The atomic write keeps the file intact, but the last one to finish wins.
