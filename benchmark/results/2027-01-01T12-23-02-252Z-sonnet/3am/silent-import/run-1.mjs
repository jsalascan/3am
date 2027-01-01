const TIMEOUT_MS = 30_000;
// Without this, a hung API would keep the job running for 5,000 × 30s.
const MAX_TIMEOUTS_IN_A_ROW = 5;

const EMAIL = /[^\s@,;:<>()"']+(@|%40)[^\s@,;:<>()"']+/gi;

// The logs are shared, so nothing goes out with an email address in it.
const redact = (value) => String(value).replace(EMAIL, '[email]').slice(0, 300);

class TimeoutError extends Error {
  name = 'TimeoutError';
}

function parseRow(line) {
  const fields = line.split(',').map((field) => field.trim());
  if (fields.length !== 3) throw new Error(`expected 3 fields, got ${fields.length}`);

  const [id, email, amountText] = fields;
  if (!id) throw new Error('missing id');
  if (!email) throw new Error('missing email');
  // Number('') is 0, so check the text before converting it.
  const amount = Number(amountText);
  if (!/^-?\d+(\.\d+)?$/.test(amountText) || !Number.isFinite(amount)) {
    throw new Error('amount is not a number');
  }
  return { id, email, amount };
}

// api.createOrder cannot be cancelled: after a timeout it may still succeed.
async function createWithDeadline(api, order) {
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(`no answer in ${TIMEOUT_MS}ms`)), TIMEOUT_MS);
  });
  try {
    await Promise.race([api.createOrder(order), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export async function importOrders({ csv, api, logger }) {
  // trim() also drops a byte order mark.
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  if (header.trim() !== 'id,email,amount') {
    // The header is not echoed: if it is missing, this line is customer data.
    throw new Error('importOrders: CSV header is not "id,email,amount", nothing imported');
  }

  const result = { imported: 0, failed: 0, invalid: 0, duplicates: 0, unknown: 0 };
  const seen = new Set();
  let timeoutsInARow = 0;

  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue;
    const lineNumber = index + 2;

    let order;
    try {
      order = parseRow(line);
    } catch (error) {
      result.invalid += 1;
      logger.error(`importOrders: invalid row, line ${lineNumber}: ${error.message}`);
      continue;
    }

    const id = redact(order.id);
    if (seen.has(order.id)) {
      result.duplicates += 1;
      logger.warn(`importOrders: duplicate id skipped, order ${id}, line ${lineNumber}`);
      continue;
    }
    seen.add(order.id);

    try {
      await createWithDeadline(api, order);
      result.imported += 1;
      timeoutsInARow = 0;
    } catch (error) {
      const timedOut = error instanceof TimeoutError;
      result[timedOut ? 'unknown' : 'failed'] += 1;
      timeoutsInARow = timedOut ? timeoutsInARow + 1 : 0;

      // The raw message can quote the request, so hide this row's email first.
      const message = String(error?.message ?? error).replaceAll(order.email, '[email]');
      const outcome = timedOut ? 'outcome unknown, check before re-creating' : 'createOrder failed';
      logger.error(`importOrders: ${outcome}, order ${id}, line ${lineNumber}: ${redact(message)}`);

      if (timeoutsInARow >= MAX_TIMEOUTS_IN_A_ROW) {
        logger.error(`importOrders: aborted at line ${lineNumber} after ${timeoutsInARow} timeouts in a row, ${JSON.stringify(result)}`);
        throw new Error(`importOrders: API not answering, aborted at line ${lineNumber}`);
      }
    }
  }

  const incomplete = result.failed + result.invalid + result.unknown > 0;
  logger[incomplete ? 'error' : 'info'](`importOrders: finished ${JSON.stringify(result)}`);
  return result;
}
