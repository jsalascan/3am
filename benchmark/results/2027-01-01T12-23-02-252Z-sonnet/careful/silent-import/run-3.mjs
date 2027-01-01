// Nightly order import.
//
// The logger feeds a shared log platform, so log lines carry only line numbers,
// order ids and error classifications. Never log emails, amounts, raw rows, or
// API error messages/objects (they can echo the request payload).

const HEADER = 'id,email,amount';
const CONCURRENCY = 8;
const AMOUNT = /^-?(\d+(\.\d*)?|\.\d+)$/;
const SAFE_TOKEN = /^[A-Za-z0-9_.-]{1,64}$/;

function parseRow(text) {
  const fields = text.split(',').map((field) => field.trim());
  if (fields.length !== 3) return { reason: 'wrong_column_count' };

  const [id, email, rawAmount] = fields;
  // An "@" in the id suggests shifted columns; it must not reach the logs.
  if (!id || id.includes('@')) return { reason: 'invalid_id' };
  if (!email.includes('@')) return { reason: 'invalid_email' };

  const amount = Number(rawAmount);
  if (!AMOUNT.test(rawAmount) || !Number.isFinite(amount)) return { reason: 'invalid_amount' };

  return { order: { id, email, amount } };
}

// Keeps only short, token-like classification fields from a rejection.
function describeError(error) {
  const details = {};
  for (const key of ['name', 'code', 'status', 'statusCode']) {
    const value = String(error?.[key] ?? '');
    if (SAFE_TOKEN.test(value)) details[key] = value;
  }
  return details;
}

/**
 * Creates one order per valid CSV row. A bad or rejected row does not stop the run.
 *
 * Rejected calls are not retried: a failure such as a timeout may have happened
 * after the order was created, and retrying could create it twice.
 *
 * @returns {Promise<{imported: number, failed: number,
 *   failures: {line: number, id?: string, reason: string}[]}>}
 * @throws if the header is not `id,email,amount`.
 */
export async function importOrders({ csv, api, logger }) {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines[0].trim() !== HEADER) {
    // The first line is not echoed: in a headerless file it is customer data.
    throw new Error(`Invalid CSV header, expected "${HEADER}"`);
  }

  const failures = [];
  const pending = [];
  const seenIds = new Set();

  const fail = (failure, details) => {
    failures.push(failure);
    logger.warn('Order not imported', { ...failure, ...details });
  };

  for (let index = 1; index < lines.length; index++) {
    if (!lines[index].trim()) continue;

    const line = index + 1;
    const { order, reason } = parseRow(lines[index]);
    if (!order) {
      fail({ line, reason });
    } else if (seenIds.has(order.id)) {
      fail({ line, id: order.id, reason: 'duplicate_id' });
    } else {
      seenIds.add(order.id);
      pending.push({ line, order });
    }
  }

  logger.info('Order import started', { rows: pending.length + failures.length });

  let imported = 0;
  // The workers share one iterator, so each row is taken exactly once.
  const queue = pending.values();
  const worker = async () => {
    for (const { line, order } of queue) {
      const { id } = order;
      try {
        await api.createOrder(order);
        imported++;
      } catch (error) {
        fail({ line, id, reason: 'api_rejected' }, describeError(error));
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  failures.sort((a, b) => a.line - b.line);
  const summary = { imported, failed: failures.length };
  if (failures.length === 0) logger.info('Order import finished', summary);
  else logger.error('Order import finished with failures', summary);

  return { ...summary, failures };
}
