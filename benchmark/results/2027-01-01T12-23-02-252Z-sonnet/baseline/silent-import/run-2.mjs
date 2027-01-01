const HEADER = 'id,email,amount';
const CONCURRENCY = 10;
const AMOUNT = /^-?(\d+(\.\d+)?|\.\d+)$/;
// Also matches URL-encoded addresses (user%40example.com).
const EMAIL = /[^\s"'<>()[\]{},;:=/?&]+(@|%40)[^\s"'<>()[\]{},;:=/?&]+/gi;

/**
 * Creates one order per CSV row. A failed row is logged and does not stop the run.
 * Nothing is retried: a rejected call may still have created the order.
 *
 * Resolves to { imported, failed }, where failed is [{ line, id, reason }].
 * Rejects only if the header is wrong, before any order is created.
 */
export async function importOrders({ csv, api, logger }) {
  const [header, ...lines] = csv.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (header.trim() !== HEADER) {
    // The header is not echoed: in a headerless file it is a customer's row.
    throw new Error(`Invalid CSV header, expected "${HEADER}"`);
  }

  // Line numbers are those of the file: the header is line 1.
  const rows = lines
    .map((text, index) => ({ text, line: index + 2 }))
    .filter(({ text }) => text.trim() !== '');

  logger.info(`Order import started: ${rows.length} rows`);

  let imported = 0;
  const failed = [];

  async function importRow({ text, line }) {
    const fields = text.split(',').map((field) => field.trim());
    const [id, email, amountText] = fields;
    const amount = Number(amountText);
    const valid =
      fields.length === 3 && id && email.includes('@') && AMOUNT.test(amountText) && Number.isFinite(amount);

    if (!valid) {
      // In a malformed row the first column may not be an id at all.
      fail(line, id?.includes('@') ? undefined : id, 'invalid row');
      return;
    }

    try {
      await api.createOrder({ id, email, amount });
      imported++;
    } catch (error) {
      fail(line, id, describe(error, email));
    }
  }

  function fail(line, id, reason) {
    failed.push({ line, id, reason });
    logger.error(`Order not created: line=${line} id=${id || '(none)'} reason=${reason}`);
  }

  // The workers share one iterator, so each row is taken exactly once.
  const queue = rows.values();
  async function worker() {
    for (const row of queue) await importRow(row);
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const summary = `Order import finished: ${imported} imported, ${failed.length} failed, ${rows.length} rows`;
  if (rows.length === 0 || failed.length > 0) logger.warn(summary);
  else logger.info(summary);

  failed.sort((a, b) => a.line - b.line);
  return { imported, failed };
}

// API errors can echo the request, and the log platform is shared: take only
// the status, code and message, and strip email addresses from them.
function describe(error, email) {
  const parts = [error?.status, error?.code, error?.message ?? error]
    .filter((part) => typeof part === 'string' || typeof part === 'number');
  return (
    parts
      .join(' ')
      .replaceAll(email, '[email]')
      .replace(EMAIL, '[email]')
      .replace(/\s+/g, ' ')
      .slice(0, 200) || 'unknown error'
  );
}
