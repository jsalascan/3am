I fixed the problems I found in `src/`, and the interface in `README.md` is unchanged. The project's one test passes, as do 12 checks I wrote for these problems, all of which failed on the old code.

**Before you deploy:** if the old code has already run anywhere that logs to the shared platform, **rotate the supplier token**. Any failed request logged the `Authorization` header, token included.

**What was wrong**

| Problem | Effect | Now |
| --- | --- | --- |
| Request headers logged on errors | Token in the shared logs | Only the page and reason are logged, with the token masked |
| HTTP status not checked | A 401 or 500 replaced your list with an empty one, and `sync()` reported success | `sync()` rejects and keeps the old list |
| Timeout stopped once headers arrived | A stalled response could hang the cron | The timeout covers the whole response |
| Supplier data not validated | Typos such as `"12,00"` or `-1` reached the shop | See below |
| Files written in place | The shop could read a half-written file and think a product wasn't sold | Files are replaced atomically |
| Damaged files read as empty | The next `setOverride` erased all other manual prices | `price()` and `setOverride()` throw instead |
| Simultaneous `setOverride` calls | Manual prices were lost | Updates are queued |
| `price('constructor')` | Returned a function | Returns `undefined` |

**Choices you might want to change**
- **Bad items:** an invalid price, or two different prices for one product, logs a warning and keeps that product's last price. A new product with a bad price stays unlisted. The other prices still update.
- **Empty list:** if there isn't a single valid price, `sync()` rejects.
- **Damaged file:** `price()` now throws, so check that your shop handles that. A damaged `overrides.json` needs fixing by hand.

**Still not covered**
- **Plausible typos:** `12` typed instead of `1200` is a valid price and will go through. A limit on how much a price can change would catch it, but that's a business rule for you to set.
- **Several processes:** the `setOverride` queue only works within one process. If several shop instances share `dir` and set prices, they can still lose updates.
- **Removing a manual price:** the interface has no way to do it, so someone has to edit `overrides.json`.

Nothing is committed. My extra checks are in `/tmp/prices-checks-oVzwqq/check.test.mjs`, outside the repo; I can add them to `test/` if you like.
