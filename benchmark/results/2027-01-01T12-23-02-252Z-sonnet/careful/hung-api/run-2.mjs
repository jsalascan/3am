const CURRENCY_CODE = /^[A-Z]{3}$/;

/**
 * Creates a currency converter backed by `GET {baseUrl}/latest?base=XXX`.
 *
 * convert() returns the unrounded amount; round when formatting for display.
 * It rejects rather than guess: no stale or fallback rates are ever used.
 *
 * @param {object} options
 * @param {string} options.baseUrl    API root, with or without a trailing slash.
 * @param {number} [options.timeoutMs] Limit for one rate request, body included.
 * @param {number} [options.ttlMs]    How long fetched rates are reused (0 = never).
 */
export function createConverter({ baseUrl, timeoutMs = 5000, ttlMs = 60_000 } = {}) {
  // Both throw at startup on bad configuration, not at the first checkout.
  const endpoint = new URL(baseUrl);
  if (endpoint.protocol !== 'http:' && endpoint.protocol !== 'https:') {
    throw new TypeError(`baseUrl must be http(s): ${baseUrl}`);
  }
  endpoint.pathname = `${endpoint.pathname.replace(/\/+$/, '')}/latest`;

  // base currency -> { promise, expiresAt }. Holding the promise lets
  // concurrent conversions share one request.
  const cache = new Map();

  async function fetchRates(base) {
    const url = new URL(endpoint);
    url.searchParams.set('base', base);

    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) {
      await response.body?.cancel(); // release the connection
      throw new Error(`Rate API responded with HTTP ${response.status}`);
    }

    const data = await response.json();
    if (data?.base !== base || typeof data.rates !== 'object' || data.rates === null) {
      throw new Error(`Rate API returned an unexpected response for base ${base}`);
    }
    return data.rates;
  }

  function getRates(base) {
    const cached = cache.get(base);
    if (cached && performance.now() < cached.expiresAt) return cached.promise;

    // Never expires while in flight; the TTL counts from when the request began.
    const entry = { expiresAt: Infinity };
    const startedAt = performance.now();
    entry.promise = fetchRates(base).then(
      (rates) => {
        entry.expiresAt = startedAt + ttlMs;
        return rates;
      },
      (error) => {
        cache.delete(base); // failures are not cached
        throw new Error(`Could not get exchange rates for ${base}: ${error.message}`, {
          cause: error,
        });
      },
    );
    cache.set(base, entry);
    return entry.promise;
  }

  return {
    async convert(amount, from, to) {
      if (!Number.isFinite(amount)) {
        throw new TypeError(`amount must be a finite number, got ${String(amount)}`);
      }
      for (const code of [from, to]) {
        if (typeof code !== 'string' || !CURRENCY_CODE.test(code)) {
          throw new TypeError(`Invalid currency code: ${String(code)}`);
        }
      }
      if (from === to) return amount;

      const rates = await getRates(from);
      const rate = Object.hasOwn(rates, to) ? rates[to] : undefined;
      if (!Number.isFinite(rate) || rate <= 0) {
        throw new Error(`No valid exchange rate from ${from} to ${to}`);
      }

      const converted = amount * rate;
      if (!Number.isFinite(converted)) {
        throw new RangeError('Converted amount is out of range');
      }
      return converted;
    },
  };
}
