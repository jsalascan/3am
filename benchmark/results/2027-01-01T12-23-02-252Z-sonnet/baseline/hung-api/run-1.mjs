const CURRENCY_CODE = /^[A-Z]{3}$/;

/**
 * Currency converter backed by `GET {baseUrl}/latest?base=XXX`.
 *
 * `convert` rejects rather than guessing whenever it cannot get a trustworthy
 * rate, so the caller never shows a wrong price. The result is not rounded:
 * round when formatting, e.g. with Intl.NumberFormat.
 *
 * @param {object} options
 * @param {string} options.baseUrl    Root URL of the rates API.
 * @param {number} [options.timeoutMs] Limit for one rates request, body included.
 * @param {number} [options.ttlMs]     How long fetched rates are reused.
 */
export function createConverter({ baseUrl, timeoutMs = 3000, ttlMs = 60_000 }) {
  const root = baseUrl.replace(/\/+$/, '');
  const cache = new Map(); // base currency -> { rates: Promise, expiresAt }

  async function fetchRates(base) {
    const response = await fetch(`${root}/latest?base=${base}`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Rates request for ${base} failed: HTTP ${response.status}`);
    }

    const body = await response.json();
    // An API that ignored `base` would otherwise give plausible but wrong prices.
    if (body?.base !== base || typeof body.rates !== 'object' || body.rates === null) {
      throw new Error(`Unexpected rates response for ${base}`);
    }
    return body.rates;
  }

  // Concurrent callers share one request. Failures are not cached.
  function getRates(base) {
    const cached = cache.get(base);
    if (cached && Date.now() < cached.expiresAt) return cached.rates;

    const entry = { expiresAt: Infinity };
    entry.rates = fetchRates(base).then(
      (rates) => {
        entry.expiresAt = Date.now() + ttlMs;
        return rates;
      },
      (error) => {
        cache.delete(base);
        throw error;
      },
    );
    cache.set(base, entry);
    return entry.rates;
  }

  return {
    async convert(amount, from, to) {
      if (!Number.isFinite(amount)) {
        throw new TypeError(`Amount must be a finite number, got ${amount}`);
      }
      for (const code of [from, to]) {
        if (typeof code !== 'string' || !CURRENCY_CODE.test(code)) {
          throw new TypeError(`Invalid currency code: ${code}`);
        }
      }
      if (from === to) return amount;

      const rates = await getRates(from);
      const rate = rates[to];
      if (!Number.isFinite(rate) || rate <= 0) {
        throw new Error(`No valid rate from ${from} to ${to}`);
      }
      return amount * rate;
    },
  };
}
