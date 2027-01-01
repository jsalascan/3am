const TIMEOUT_MS = 2000; // per attempt, covers headers and body
const RETRY_DELAYS_MS = [200, 400]; // a shopper is waiting, so keep this short

const CURRENCY = /^[A-Z]{3}$/;

export function createConverter({ baseUrl }) {
  const endpoint = `${String(baseUrl).replace(/\/+$/, '')}/latest`;
  new URL(endpoint); // a bad baseUrl should fail at startup, not at checkout

  return {
    async convert(amount, from, to) {
      if (!Number.isFinite(amount)) {
        throw new TypeError(`convert: amount must be a finite number, got ${typeof amount} ${Number(amount)}`);
      }
      for (const code of [from, to]) {
        if (typeof code !== 'string' || !CURRENCY.test(code)) {
          throw new TypeError('convert: currency must be a 3-letter uppercase code such as "EUR"');
        }
      }
      if (from === to) return amount;

      try {
        const rate = await fetchRate(endpoint, from, to);
        const converted = amount * rate;
        if (!Number.isFinite(converted)) throw new Error('result is not a finite number');
        return converted;
      } catch (cause) {
        throw new Error(`convert ${from}->${to} failed: ${describe(cause)}`, { cause });
      }
    },
  };
}

async function fetchRate(endpoint, from, to) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await requestRate(endpoint, from, to);
    } catch (error) {
      if (!isTransient(error) || attempt >= RETRY_DELAYS_MS.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
    }
  }
}

async function requestRate(endpoint, from, to) {
  const url = new URL(endpoint);
  url.searchParams.set('base', from);
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });

  if (!response.ok) {
    await response.body?.cancel();
    const error = new Error(`rates API answered HTTP ${response.status}`);
    error.transient = response.status === 429 || response.status >= 500;
    throw error;
  }

  const body = await response.json();
  if (body?.base !== from) throw new Error(`rates API did not answer for base ${from}`);
  const rate = body.rates?.[to];
  if (!Number.isFinite(rate) || rate <= 0) throw new Error(`rates API gave no usable rate for ${to}`);
  return rate;
}

// fetch reports network failures (also mid-body) as TypeError, and our deadline as TimeoutError.
function isTransient(error) {
  return error.transient === true || error.name === 'TypeError' || error.name === 'TimeoutError';
}

// fetch hides the useful part ("ECONNREFUSED") one level down, in error.cause.
function describe(error) {
  const detail = error.cause?.code ?? error.cause?.message;
  return detail ? `${error.message} (${detail})` : error.message;
}
