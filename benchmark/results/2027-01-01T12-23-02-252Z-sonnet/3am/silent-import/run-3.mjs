const HEADER = 'id,email,amount';
// Number() alone would turn "" into 0 and accept "0x1A" or "1e3".
const AMOUNT = /^-?\d+(\.\d+)?$/;
const TIMEOUT_MS = 30_000;

export async function importOrders({ csv, api, logger }) {
  const [header, ...rows] = csv.replace(/^\uFEFF/, '').split(/\r?\n/);
  // A wrong or empty file must fail the job, not "import 0 orders" successfully.
  if (header.trim() !== HEADER) {
    throw new Error(`importOrders: bad CSV header, expected "${HEADER}"`);
  }

  const result = { imported: 0, failed: 0, unknown: 0, invalid: 0 };
  const seen = new Set();

  for (const [index, row] of rows.entries()) {
    if (row.trim() === '') continue;
    const line = index + 2;
    const fields = row.split(',').map((field) => field.trim());
    const [id, email, rawAmount] = fields;
    const amount = Number(rawAmount);

    // The row itself is never logged: it holds an email address.
    let problem;
    if (fields.length !== 3) problem = 'wrong number of columns';
    else if (!id) problem = 'missing id';
    else if (!email.includes('@')) problem = 'bad email';
    else if (!AMOUNT.test(rawAmount) || !Number.isFinite(amount)) problem = 'bad amount';
    else if (seen.has(id)) problem = 'duplicate id in file';
    if (problem) {
      result.invalid++;
      // With the wrong column count, the first field may not be an id.
      const label = fields.length === 3 ? ` id=${redact(id)}` : '';
      logger.warn(`importOrders: skipped line ${line}${label}: ${problem}`);
      continue;
    }
    seen.add(id);

    const timedOut = Symbol('timedOut');
    let timer;
    try {
      const outcome = await Promise.race([
        api.createOrder({ id, email, amount }),
        new Promise((resolve) => {
          timer = setTimeout(resolve, TIMEOUT_MS, timedOut);
        }),
      ]);
      if (outcome === timedOut) {
        // The order may still be created, so this is not counted as failed and not retried.
        result.unknown++;
        logger.error(`importOrders: createOrder timed out, line ${line} id=${redact(id)}: no reply in ${TIMEOUT_MS} ms, order may or may not exist`);
      } else {
        result.imported++;
      }
    } catch (error) {
      result.failed++;
      const cause = String(error?.message ?? error).replaceAll(email, '[email]');
      const code = error?.code ?? error?.status;
      logger.error(`importOrders: createOrder failed, line ${line} id=${redact(id)}${code ? ` code=${code}` : ''}: ${redact(cause)}`);
    } finally {
      clearTimeout(timer);
    }
  }

  const summary = `importOrders: done, imported=${result.imported} failed=${result.failed} unknown=${result.unknown} invalid=${result.invalid}`;
  if (result.failed || result.unknown || result.invalid) logger.error(summary);
  else logger.info(summary);
  return result;
}

// API error messages and shifted columns can carry email addresses into the shared logs.
function redact(text) {
  return text.replace(/[^\s@"'<>(),;:=]+@[^\s@"'<>(),;:=]+/g, '[email]');
}
