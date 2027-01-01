I fixed the problems I found in `src/`. The README interface is unchanged, the existing test passes, and a temporary script of failure cases passes too (it's outside the repo).

**Before you deploy: if this code has already run against the real supplier with your shared logging, rotate the API token.** Any failed request logged the `Authorization` header, token included.

**Fixed**
- **Price list wiped:** an error response such as a 500 or 401 was read as an empty or partial list and saved over yours. `sync()` now rejects and keeps the old list, including for empty or malformed responses.
- **Token in logs:** errors are now logged and thrown with the token removed.
- **Timeout:** it stopped once headers arrived, so a stalled response could hang `sync()`. It now covers the whole answer.
- **Lost hand-set prices:** an unreadable `overrides.json` counted as empty, so the next `setOverride` erased the rest. Simultaneous calls could also drop each other's changes.
- **Half-written files:** a price lookup during a save could return `undefined`. Files are now replaced in one step.
- **Typos in the supplier's list:** values like `"12,00"` or `-1` were saved as prices.
- **Odd product codes:** `price('constructor')` returned a JavaScript function instead of `undefined`.

**Choices you might change**
- A product with an invalid price keeps its last good one, or is left out if it never had one. A warning is logged, and the rest of the list still updates.
- A damaged `prices.json` or `overrides.json` now makes `price()` throw rather than answer as if the file were empty. Check that the shop handles that error.

**Not covered**
- **Believable mistakes:** a price of `12` typed instead of `1200`, or a valid but much shorter list, is still accepted. Catching these needs a limit you'd choose, such as rejecting a sync that drops more than some share of products.
- **Several processes:** simultaneous `setOverride` calls are only safe within one `createPrices` instance. If several processes or instances set prices, they need a file lock or a database.
- **Lookup speed:** `price()` still reads the files on every call. With about 4,000 products, measure this if the shop looks up many prices per page.

The new failure cases aren't in `test/`, since you asked for changes in `src/`. I can add them if you like.
