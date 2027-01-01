I fixed the problems I found in `src/`, and the interface in `README.md` is unchanged. All 18 tests pass; I added 17 of them in `test/failures.test.mjs`. Nothing is committed.

**Before you deploy:** if the old code has ever run with the real token, check the shared log platform. It logged the request headers, including `Authorization`, whenever a request failed. If you find it there, rotate the token.

**What was wrong**

| Problem | Effect | Now |
| --- | --- | --- |
| Token in error logs | Anyone with access to the logs could read it | Removed from logs and thrown errors |
| Error responses treated as success | A 401 or 500 could replace your list with an empty or partial one | `sync()` rejects and keeps the last list. The same applies to empty or malformed responses |
| Timeout stopped at the response headers | A stalled download could hang | It covers the whole response |
| Supplier rows not checked | Typos such as `"12.00"` or `-1` were published | Wrong rows are skipped and logged |
| Unreadable files treated as empty | The next manual price could erase all the others | It raises an error and leaves the file alone |
| Files rewritten in place | A price lookup during a sync could return "not sold" | Files are replaced in one step |
| Simultaneous `setOverride` calls | Manual prices got lost | Queued within one process |
| SKUs such as `toString` or `__proto__` | Wrong results | Treated like any other SKU |

**Decisions you may want to change**
- **Wrong rows:** the product keeps its last good price, or stays unlisted if it never had one. The rest of the list still updates.
- **Damaged files:** `price()` now rejects instead of answering as if the file were empty, so check that the shop handles that.

**Still not covered**
- A valid but wrong price, such as `12` typed for `1200`, is still accepted. So is a well-formed list with many products missing. Catching either needs limits that you'd have to choose.
- If several processes call `setOverride` on the same `dir`, changes can still be lost.

To check that the tests catch the old bugs, I temporarily put the original code back in `src/`: 16 tests failed. The two that passed were the existing test and one confirming that a sync still repairs a damaged price list. I then restored the fixes and reran everything.
