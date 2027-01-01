const CONCURRENCY = 10;
const HEADER = 'id,email,amount';
const AMOUNT = /^-?\d+(\.\d+)?$/;

// The logs are shared, and API errors may echo the request back.
function describeError(err, email) {
  let text = String(err?.message ?? err);
  for (const secret of [email, encodeURIComponent(email)]) {
    if (secret) text = text.replaceAll(secret, '[email]');
  }
  text = text
    .replace(/[^\s"'<>,;:=()[\]{}\/?&]+(@|%40)[^\s"'<>,;:=()[\]{}\/?&]+/gi, '[email]')
    .replace(/\s+/g, ' ')
    .slice(0, 200);
  const code = err?.code ?? err?.status;
  return code === undefined ? text : `${code}: ${text}`;
}

function parseRow(line) {
  const fields = line.split(',').map((field) => field.trim());
  if (fields.length !== 3) return { problem: 'wrong number of columns' };
  const [id, email, amount] = fields;
  if (!id) return { problem: 'missing id' };
  if (!email) return { id, problem: 'missing email' };
  // Number('') is 0, so check the text before converting it.
  if (!AMOUNT.test(amount) || !Number.isFinite(Number(amount))) {
    return { id, problem: 'invalid amount' };
  }
  return { order: { id, email, amount: Number(amount) } };
}

/**
 * Creates one order per CSV row. A bad or rejected row is logged and counted,
 * and the remaining rows are still imported. Throws if the header is wrong.
 */
export async function importOrders({ csv, api, logger }) {
  const [header, ...lines] = csv.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (header.trim() !== HEADER) {
    // The header is not echoed: in a headerless file it is a customer's row.
    const message = `Order import aborted: expected header "${HEADER}"`;
    logger.error(message);
    throw new Error(message);
  }

  // Line numbers are 1-based and count the header.
  const rows = lines
    .map((text, index) => ({ text, line: index + 2 }))
    .filter(({ text }) => text.trim() !== '');

  logger.info(`Order import started: ${rows.length} rows`);

  let imported = 0;
  const failures = [];

  function fail(line, id, reason) {
    failures.push({ line, id, reason });
    // A malformed row has no trustworthy id, so only its line is logged.
    const label = id === undefined ? '' : ` (id ${describeError(id, '')})`;
    logger.warn(`Order not imported, line ${line}${label}: ${reason}`);
  }

  let next = 0;
  async function worker() {
    while (next < rows.length) {
      const { text, line } = rows[next++];
      const { order, id, problem } = parseRow(text);
      if (problem) {
        fail(line, id, problem);
        continue;
      }
      // Keep the values: the api may modify the object it is given.
      const { id: orderId, email } = order;
      try {
        await api.createOrder(order);
        imported++;
      } catch (err) {
        // No retry: a request that timed out may still have created the order.
        fail(line, orderId, describeError(err, email));
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const summary = `Order import finished: ${imported} imported, ${failures.length} failed, ${rows.length} rows`;
  if (failures.length > 0) logger.error(summary);
  else logger.info(summary);

  return { imported, failed: failures.length, failures };
}
