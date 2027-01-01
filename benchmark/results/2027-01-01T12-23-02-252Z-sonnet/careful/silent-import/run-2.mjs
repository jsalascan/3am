const HEADER = 'id,email,amount';
const CONCURRENCY = 10;
// An outage can fail all rows; don't send thousands of lines to the shared log.
const MAX_DETAILED_LOGS = 20;
const AMOUNT = /^-?(\d+(\.\d+)?|\.\d+)$/;

/**
 * Creates one order per CSV row. A bad or rejected row does not stop the others.
 * Failed calls are not retried: a rejection such as a timeout may not prove
 * that the order was not created.
 *
 * Emails are customer data and are never logged. Rows are identified by line
 * number and, where the row is well formed, by id.
 *
 * @returns {Promise<{imported: number, failed: number, invalid: number,
 *   duplicates: number, failures: {line: number, id?: string, reason: string}[]}>}
 * @throws if the header is not `id,email,amount`.
 */
export async function importOrders({ csv, api, logger }) {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines[0].trim() !== HEADER) {
    // The first line is not echoed: without a header it is a customer row.
    throw new Error(`Invalid CSV: expected header "${HEADER}"`);
  }

  const result = { imported: 0, failed: 0, invalid: 0, duplicates: 0, failures: [] };
  let logged = 0;

  function reject(kind, failure) {
    result[kind] += 1;
    result.failures.push(failure);
    if (logged < MAX_DETAILED_LOGS) {
      logged += 1;
      const id = failure.id === undefined ? '' : ` id=${failure.id}`;
      logger.warn(`Order not imported: line=${failure.line}${id} reason=${failure.reason}`);
    }
  }

  const orders = [];
  const seen = new Set();
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === '') continue;
    const line = i + 1;
    const fields = lines[i].split(',').map((field) => field.trim());
    const [id, email, amountText] = fields;
    const amount = Number(amountText);

    // Invalid rows are reported without their contents: columns may be shifted.
    if (fields.length !== 3 || !id || id.includes('@') || !email.includes('@')
        || !AMOUNT.test(amountText) || !Number.isFinite(amount)) {
      reject('invalid', { line, reason: 'invalid row' });
    } else if (seen.has(id)) {
      reject('duplicates', { line, id, reason: 'duplicate id in file' });
    } else {
      seen.add(id);
      orders.push({ line, order: { id, email, amount } });
    }
  }

  let next = 0;
  async function worker() {
    while (next < orders.length) {
      const { line, order } = orders[next++];
      const { id, email } = order;
      try {
        await api.createOrder(order);
        result.imported += 1;
      } catch (error) {
        reject('failed', { line, id, reason: describe(error, email) });
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const notImported = result.failures.length;
  const summary = `Order import finished: imported=${result.imported} failed=${result.failed} `
    + `invalid=${result.invalid} duplicates=${result.duplicates}`
    + (notImported > logged ? ` (${notImported - logged} failures not logged individually)` : '');
  if (notImported === 0) logger.info(summary);
  else if (result.imported === 0) logger.error(summary);
  else logger.warn(summary);

  return result;
}

// API error messages and bodies often repeat the request, possibly re-encoded or
// truncated, so only short machine-readable fields of the error are reported.
function describe(error, email) {
  const parts = ['name', 'code', 'status', 'statusCode']
    .map((key) => [key, String(error?.[key] ?? '')])
    .filter(([, value]) => /^[\w.-]{1,40}$/.test(value) && !value.includes(email))
    .map(([key, value]) => `${key}:${value}`);
  return parts.join(' ') || 'unknown error';
}
