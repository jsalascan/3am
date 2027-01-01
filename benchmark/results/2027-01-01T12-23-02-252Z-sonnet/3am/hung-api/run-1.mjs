const TIMEOUT_MS = 2000; // per attempt, covers headers and body
const RETRY_DELAYS_MS = [200, 400];
const CURRENCY = /^[A-Z]{3}$/;

export function createConverter({ baseUrl }) {
  const root = String(baseUrl).replace(/\/+$/, '');

  return {
    async convert(amount, from, to) {
      if (!Number.isFinite(amount)) {
        throw new TypeError(`convert: amount must be a finite number, got ${String(amount)}`);
      }
      for (const code of [from, to]) {
        if (typeof code !== 'string' || !CURRENCY.test(code)) {
          throw new TypeError(`convert: invalid currency code ${JSON.stringify(code)}`);
        }
      }
      if (from === to) return amount;

      try {
        const body = await getLatest(root, from);
        const converted = amount * readRate(body, from, to);
        if (!Number.isFinite(converted)) throw new Error('result is not a finite number');
        return converted;
      } catch (cause) {
        throw new Error(`convert ${from}->${to} failed: ${cause.message}`, { cause });
      }
    },
  };
}

// A GET changes nothing, so it is safe to repeat.
async function getLatest(root, base) {
  for (let attempt = 0; ; attempt++) {
    let retryable = true;
    try {
      const response = await fetch(`${root}/latest?base=${base}`, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        retryable = response.status === 429 || response.status >= 500;
        await response.body?.cancel();
        throw new Error(`rates API answered HTTP ${response.status}`);
      }
      return await response.json();
    } catch (error) {
      // Bad JSON will not improve by asking again.
      if (error instanceof SyntaxError) retryable = false;
      if (!retryable || attempt >= RETRY_DELAYS_MS.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
    }
  }
}

function readRate(body, base, to) {
  if (body?.base !== base) throw new Error(`rates API did not answer for base ${base}`);
  const rate = body.rates && Object.hasOwn(body.rates, to) ? body.rates[to] : undefined;
  if (!Number.isFinite(rate) || rate <= 0) throw new Error(`rates API gave no usable rate for ${to}`);
  return rate;
}
