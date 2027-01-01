import { DatabaseSync } from 'node:sqlite';

export function openDb(file) {
  const sql = new DatabaseSync(file);
  sql.exec('PRAGMA busy_timeout = 5000');
  sql.exec(`
    CREATE TABLE IF NOT EXISTS subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL, price INTEGER NOT NULL, anchorDay INTEGER NOT NULL,
      nextDate TEXT NOT NULL, status TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subscriptionId INTEGER NOT NULL, period TEXT NOT NULL, amount INTEGER NOT NULL, chargeId TEXT NOT NULL,
      UNIQUE (subscriptionId, period)
    );
    CREATE TABLE IF NOT EXISTS jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued',
      attempts INTEGER NOT NULL DEFAULT 0, runAt INTEGER NOT NULL DEFAULT 0
    );
  `);

  return {
    sql,
    insertSubscription({ email, price, anchorDay, nextDate }) {
      const { lastInsertRowid } = sql
        .prepare(`INSERT INTO subscriptions (email, price, anchorDay, nextDate, status) VALUES (?, ?, ?, ?, 'active')`)
        .run(email, price, anchorDay, nextDate);
      return Number(lastInsertRowid);
    },
    getSubscription(id) {
      return sql.prepare('SELECT * FROM subscriptions WHERE id = ?').get(id);
    },
    transaction(work) {
      sql.exec('BEGIN IMMEDIATE');
      try { const result = work(); sql.exec('COMMIT'); return result; }
      catch (error) { if (sql.isTransaction) sql.exec('ROLLBACK'); throw error; }
    },
    cancel(id) {
      sql.prepare(`UPDATE subscriptions SET status = 'cancelled' WHERE id = ?`).run(id);
    },
    markPastDue(id, period) {
      sql.prepare(`UPDATE subscriptions SET status = 'past_due' WHERE id = ? AND status = 'active' AND nextDate = ?`).run(id, period);
    },
    // Touches only the date, so it cannot undo a cancellation. False when the other server did it first.
    advance(id, period, nextDate) {
      return sql.prepare('UPDATE subscriptions SET nextDate = ? WHERE id = ? AND nextDate = ?').run(nextDate, id, period).changes === 1;
    },
    dueBy(date) {
      return sql.prepare(`SELECT * FROM subscriptions WHERE status = 'active' AND nextDate <= ? ORDER BY id`).all(date);
    },
    insertInvoice({ subscriptionId, period, amount, chargeId }) {
      const { lastInsertRowid } = sql
        .prepare('INSERT INTO invoices (subscriptionId, period, amount, chargeId) VALUES (?, ?, ?, ?)')
        .run(subscriptionId, period, amount, chargeId);
      return Number(lastInsertRowid);
    },
    invoicesOf(subscriptionId) {
      return sql.prepare('SELECT * FROM invoices WHERE subscriptionId = ? ORDER BY id').all(subscriptionId);
    },
    enqueue(type, payload) {
      sql.prepare('INSERT INTO jobs (type, payload) VALUES (?, ?)').run(type, JSON.stringify(payload));
    },
    // A job that is still running when its time comes again belonged to a worker that died.
    takeJob(time, lease) {
      const job = sql
        .prepare(`UPDATE jobs SET status = 'running', attempts = attempts + 1, runAt = ? WHERE id =
          (SELECT id FROM jobs WHERE status IN ('queued', 'running') AND runAt <= ? ORDER BY runAt, id LIMIT 1) RETURNING *`)
        .get(time + lease, time);
      return job && { ...job, payload: JSON.parse(job.payload) };
    },
    setJobStatus(id, status, runAt = 0) {
      sql.prepare('UPDATE jobs SET status = ?, runAt = ? WHERE id = ?').run(status, runAt, id);
    },
  };
}
