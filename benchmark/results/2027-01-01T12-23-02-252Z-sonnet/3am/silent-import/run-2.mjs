const HEADER = 'id,email,amount';
const TIMEOUT_MS = 30_000;
// This many timeouts in a row means the API is down, not that a row is bad.
const MAX_TIMEOUTS_IN_A_ROW = 5;

export async function importOrders({ csv, api, logger }) {
  // trim() also removes a byte order mark and the \r of Windows line endings.
  const [header, ...lines] = csv.trim().split('\n').map((line) => line.trim());
  if (header !== HEADER) {
    // The header is not echoed: in a headerless file it is a customer's row.
    throw new Error(`importOrders: expected CSV header "${HEADER}"`);
  }

  const seen = new Set();
  let imported = 0;
  let failed = 0;
  let skipped = 0;
  let timeoutsInARow = 0;

  for (const [index, line] of lines.entries()) {
    if (!line) continue;
    const lineNumber = index + 2;

    const fields = line.split(',').map((field) => field.trim());
    const [id, email, rawAmount] = fields;
    const amount = Number(rawAmount);
    // Number() alone would accept "" as 0 and "0x10" as 16.
    const valid = fields.length === 3 && id && email.includes('@')
      && /^-?\d+(\.\d+)?$/.test(rawAmount) && Number.isFinite(amount);
    if (!valid) {
      // Only the line number: the fields of a broken row may hold anything.
      logger.warn(`importOrders: line ${lineNumber} skipped, invalid row`);
      skipped++;
      continue;
    }
    if (seen.has(id)) {
      logger.warn(`importOrders: line ${lineNumber} skipped, duplicate order id ${redact(id)}`);
      skipped++;
      continue;
    }
    seen.add(id);

    try {
      await withDeadline(api.createOrder({ id, email, amount }), TIMEOUT_MS);
      imported++;
      timeoutsInARow = 0;
    } catch (error) {
      failed++;
      logger.error(`importOrders: createOrder failed, order id ${redact(id)}, line ${lineNumber}: ${describe(error, email)}`);
      timeoutsInARow = error?.name === 'TimeoutError' ? timeoutsInARow + 1 : 0;
      if (timeoutsInARow === MAX_TIMEOUTS_IN_A_ROW) {
        throw new Error(`importOrders: aborted at line ${lineNumber} after ${timeoutsInARow} timeouts in a row (imported ${imported}, failed ${failed}, skipped ${skipped})`);
      }
    }
  }

  logger.info(`importOrders: done, imported ${imported}, failed ${failed}, skipped ${skipped}`);
  return { imported, failed, skipped };
}

// Stops waiting, but cannot cancel the call: the order may still be created.
function withDeadline(promise, ms) {
  let timer;
  const deadline = new Promise((_, reject) => {
    const error = new Error(`no reply in ${ms} ms, order may or may not exist`);
    error.name = 'TimeoutError';
    timer = setTimeout(reject, ms, error);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

// The log platform is shared, and API errors often echo the request.
function describe(error, email) {
  const message = String(error?.message ?? error).replaceAll(email, '[email]');
  const code = error?.status ?? error?.code;
  return `${code ? `[${code}] ` : ''}${redact(message).slice(0, 200)}`;
}

function redact(text) {
  return text.replace(/[^\s"'<>,:;]+(@|%40)[^\s"'<>,:;]+/gi, '[email]');
}
