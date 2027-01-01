import { openDb } from './db.mjs';
import { createSubscriptions } from './subscriptions.mjs';
import { createDaily } from './daily.mjs';
import { createWorker } from './worker.mjs';

export function createBilling({ file, gateway, mailer, logger = console, now = Date.now }) {
  const db = openDb(file);
  const deps = { db, gateway, mailer, logger, now };
  return {
    ...createSubscriptions(deps),
    invoices: db.invoicesOf,
    runDaily: createDaily(deps),
    work: createWorker(deps),
  };
}
