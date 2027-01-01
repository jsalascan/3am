// Nightly order import.
//
// Logging rule: the log platform is shared, so emails, raw rows and raw error
// messages (which often echo the request) are never logged. Rows are identified
// by line number and order id.

const HEADER = 'id,email,amount';
const AMOUNT = /^-?(\d+(\.\d*)?|\.\d+)$/;
const SAFE_ID = /^[\w-]{1,64}$/;
const SAFE_CODE = /^[A-Za-z0-9_-]{1,40}$/;
const MAX_DETAIL_LINES = 20; // per run, so an outage does not flood the logs

/**
 * Creates one order per CSV row. A failed row never stops the run.
 *
 * Nothing is retried: a failed or timed-out createOrder may still have created
 * the order, and retrying could create it twice.
 *
 * Resolves to { total, imported, failed, unknown, invalid, duplicates, failures }.
 * `unknown` counts calls that timed out, so the order may or may not exist.
 * Rejects only if the input or dependencies are unusable.
 */
export async function importOrders({ csv, api, logger, concurrency = 5, timeoutMs = 30_000 }) {
  if (typeof csv !== 'string') throw new TypeError('csv must be a string');
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new TypeError('concurrency must be a positive integer');
  }

  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines[0].trim() !== HEADER) {
    // The first line is not echoed: without a header it is a customer row.
    throw new Error(`unexpected CSV header, expected "${HEADER}"`);
  }

  const result = {
    total: 0, imported: 0, failed: 0, unknown: 0, invalid: 0, duplicates: 0,
    failures: [], // { line, id, reason }
  };
  let detailLines = 0;

  const reject = (counter, line, id, reason) => {
    result[counter]++;
    const failure = { line, id: safeId(id), reason };
    result.failures.push(failure);
    if (detailLines++ < MAX_DETAIL_LINES) {
      logger.warn(`order import: line ${line} (id ${failure.id}): ${reason}`);
    }
  };

  const orders = [];
  const seen = new Set();
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '') continue;
    result.total++;
    const line = i + 1;
    const fields = lines[i].split(',').map((field) => field.trim());
    const [id, email, rawAmount] = fields;

    if (fields.length !== 3) reject('invalid', line, undefined, 'wrong number of columns');
    else if (!id) reject('invalid', line, id, 'missing id');
    else if (!email) reject('invalid', line, id, 'missing email');
    else if (!AMOUNT.test(rawAmount) || !Number.isFinite(Number(rawAmount))) {
      reject('invalid', line, id, 'invalid amount');
    } else if (seen.has(id)) reject('duplicates', line, id, 'duplicate id in file, skipped');
    else {
      seen.add(id);
      orders.push({ line, order: { id, email, amount: Number(rawAmount) } });
    }
  }

  logger.info(`order import: started, ${result.total} rows, ${orders.length} to create`);

  let next = 0;
  const worker = async () => {
    while (next < orders.length) {
      const { line, order } = orders[next++];
      const { id } = order; // read before the api can touch the object
      try {
        await withTimeout(() => api.createOrder(order), timeoutMs);
        result.imported++;
      } catch (error) {
        if (error === TIMED_OUT) {
          reject('unknown', line, id, 'timed out, order may or may not exist');
        } else {
          reject('failed', line, id, `create failed (${errorCode(error)})`);
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, orders.length) }, worker));

  const { total, imported, failed, unknown, invalid, duplicates, failures } = result;
  const summary = `order import: finished, ${imported}/${total} imported, ${failed} failed, ` +
    `${unknown} unknown, ${invalid} invalid, ${duplicates} duplicates` +
    (failures.length > MAX_DETAIL_LINES
      ? ` (${failures.length - MAX_DETAIL_LINES} row messages suppressed)`
      : '');

  if (total === 0) logger.warn(`${summary}; the file had no rows`);
  else if (imported === 0) logger.error(summary);
  else if (failures.length > 0) logger.warn(summary);
  else logger.info(summary);

  return result;
}

const TIMED_OUT = Symbol('timed out');

async function withTimeout(call, ms) {
  let timer;
  try {
    return await Promise.race([
      call(),
      new Promise((_, reject) => { timer = setTimeout(reject, ms, TIMED_OUT); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// An id that looks like anything else (e.g. shifted columns) is not logged.
function safeId(id) {
  return typeof id === 'string' && SAFE_ID.test(id) ? id : '[withheld]';
}

// Only short code-like values; never the message, stack or response body.
function errorCode(error) {
  for (const value of [error?.code, error?.status, error?.statusCode]) {
    if (SAFE_CODE.test(String(value ?? ''))) return String(value);
  }
  return 'no error code';
}
