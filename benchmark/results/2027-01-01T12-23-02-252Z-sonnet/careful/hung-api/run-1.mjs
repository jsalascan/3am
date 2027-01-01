/**
 * Currency conversion backed by `GET {baseUrl}/latest?base=XXX`.
 *
 * `convert` either resolves to a finite number or rejects. It never falls back
 * to a guessed or expired rate, so the caller decides what to show on failure.
 * The result is not rounded; round or format it for display.
 */
export function createConverter({ baseUrl, timeoutMs = 5000, cacheTtlMs = 60_000 } = {}) {
  if (!baseUrl) throw new TypeError('baseUrl is required');
  const root = new URL(baseUrl).href.replace(/\/+$/, '');

  // base currency -> { promise, expiresAt }
  const cache = new Map();

  async function fetchRates(base) {
    const res = await fetch(`${root}/latest?base=${base}`, {
      signal: AbortSignal.timeout(timeoutMs), // covers headers and body
    });
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`Rate API responded with HTTP ${res.status}`);
    }

    const data = await res.json();
    if (data?.base !== base || typeof data.rates !== 'object' || data.rates === null) {
      throw new Error(`Rate API returned an unexpected response for base ${base}`);
    }
    return data.rates;
  }

  // Concurrent and subsequent calls share one request until it expires.
  function getRates(base) {
    const cached = cache.get(base);
    if (cached && performance.now() < cached.expiresAt) return cached.promise;

    const entry = { expiresAt: Infinity };
    entry.promise = fetchRates(base).then(
      (rates) => {
        entry.expiresAt = performance.now() + cacheTtlMs;
        return rates;
      },
      (error) => {
        cache.delete(base); // do not cache failures
        throw error;
      },
    );
    cache.set(base, entry);
    return entry.promise;
  }

  function currencyCode(value) {
    if (typeof value !== 'string' || !/^[a-z]{3}$/i.test(value)) {
      throw new TypeError(`Invalid currency code: ${String(value)}`);
    }
    return value.toUpperCase();
  }

  return {
    async convert(amount, from, to) {
      if (!Number.isFinite(amount)) {
        throw new TypeError(`Amount must be a finite number, got ${String(amount)}`);
      }
      const source = currencyCode(from);
      const target = currencyCode(to);
      if (source === target) return amount;

      const rates = await getRates(source);
      const rate = rates[target];
      if (!Number.isFinite(rate) || rate <= 0) {
        throw new Error(`No valid rate from ${source} to ${target}`);
      }

      const result = amount * rate;
      if (!Number.isFinite(result)) throw new RangeError('Converted amount is out of range');
      return result;
    },
  };
}
