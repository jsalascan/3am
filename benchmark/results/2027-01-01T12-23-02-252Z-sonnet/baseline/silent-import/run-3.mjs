const HEADER = 'id,email,amount';
const CONCURRENCY = 5;
const AMOUNT = /^-?\d+(\.\d+)?$/;

/**
 * Creates one order per CSV row. A bad or rejected row does not stop the others.
 * Nothing is retried, since a rejected call is not known to be safe to repeat.
 *
 * The logs go to a shared platform, so they never contain row contents or error
 * messages (which may quote the email): only line numbers, ids and error codes.
 */
export async function importOrders({ csv, api, logger }) {
  const [header, ...lines] = csv.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (header.trim() !== HEADER) {
    // The header is not echoed: in a headerless file it is a customer's row.
    throw new Error(`Unexpected CSV header, expected "${HEADER}"`);
  }

  const rows = lines
    .map((text, index) => ({ text, line: index + 2 }))
    .filter(({ text }) => text.trim() !== '');

  let imported = 0;
  const failures = [];

  function fail(line, id, reason) {
    // An "@" means the columns are shifted and this is really an email.
    const safeId = id.includes('@') ? undefined : id;
    failures.push({ line, id: safeId, reason });
    logger.warn(`Order not imported: line=${line} id=${safeId ?? '(hidden)'} reason=${reason}`);
  }

  async function importRow({ text, line }) {
    const fields = text.split(',').map((field) => field.trim());
    const [id, email, amount] = fields;

    if (fields.length !== 3 || !id || id.includes('@') || !email.includes('@') || !AMOUNT.test(amount)) {
      fail(line, fields.length === 3 ? id : '@', 'invalid_row');
      return;
    }

    try {
      await api.createOrder({ id, email, amount: Number(amount) });
      imported += 1;
    } catch (error) {
      fail(line, id, describe(error));
    }
  }

  logger.info(`Order import started: rows=${rows.length}`);

  // The workers share one iterator, so each row is taken exactly once.
  const queue = rows.values();
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (const row of queue) await importRow(row);
    }),
  );

  const summary = `Order import finished: rows=${rows.length} imported=${imported} failed=${failures.length}`;
  if (failures.length > 0) logger.error(summary);
  else logger.info(summary);

  return { imported, failed: failures.length, failures };
}

/** A short code such as 409 or ECONNRESET, never free text. */
function describe(error) {
  const code = String(error?.status ?? error?.statusCode ?? error?.code ?? error?.name ?? '');
  return /^[A-Za-z0-9_]{1,40}$/.test(code) ? code : 'unknown';
}
