Everything checks out: the on-disk format matches the README, and no temp files are left behind.

## Summary

I reviewed `src/`, fixed the problems, and kept the `README.md` interface unchanged. All 12 tests pass (`npm test`). Nothing is committed yet.

### Problems found and fixed

1. **Critical: a supplier error wiped the price list.** An error response like `{ "error": ... }` has no `items` and no `next`. `sync()` treated it as an empty last page and wrote an empty `prices.json`, so the shop lost every price. Responses are now checked for HTTP status and shape, and any failure rejects. The last good list is kept.
2. **Security: the API token was logged.** The logger received the whole request object, including the `Authorization` header. The log now records only the page and the error message. **The token has already gone to the shared log platform, so rotate it.**
3. **Timeout did not cover the body.** The timer was cleared before the body was read, so a stalled response hung forever. It now covers the whole request.
4. **Truncated or looping pagination was accepted.** A missing `next`, or a `next` that does not move forward, is now an error. There is also a page cap.
5. **Corrupt JSON was read as `{}`.** A corrupt `overrides.json` was silently overwritten on the next `setOverride`, which destroys the hand-set prices. Corrupt files now throw.
6. **Inherited names returned wrong values.** `price('constructor')` returned a function. Lookups now check own properties only.
7. **Non-atomic writes.** A crash mid-write could truncate a price file. Writes now go to a temp file, are fsynced, and are renamed into place.
8. **Lost updates and overlapping runs.** Concurrent `setOverride` calls could drop each other's changes, and overlapping cron runs could interleave. Both are now serialized.
9. **Bad supplier data.** Items without a string SKU, or with a price that is not a positive integer, now reject the whole sync instead of being stored.

### Tests
I added 11 tests. Nine fail on the original code and pass now. The other two are regression guards: one was already passing, and the other is the original test. The atomic-write fix has no failing test, because simulating a crash mid-write needs fault injection; I checked it with a manual run instead. Its output showed no leftover temp files and the correct format.

### Decisions to confirm before production
- **One bad row blocks the whole sync.** A single invalid price (for example `"12.00"` or `0`) makes every sync fail until the supplier fixes it. Tell me if you would rather skip bad rows and log them.
- **A corrupt `overrides.json` makes `price()` throw for every SKU.** That is deliberate: it is loud, and it stops the shop from quietly ignoring staff prices. Atomic writes make corruption unlikely.
- **Supplier `next` must be present.** The docs say `null` on the last page, so a missing field is now treated as an error.

I also left a scratch script in `/tmp/pc`, outside the repo. I could not delete it because the sandbox asked for approval.
