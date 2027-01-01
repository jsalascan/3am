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
      subscriptionId INTEGER NOT NULL, period TEXT NOT NULL, amount INTEGER NOT NULL, chargeId TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued'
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
    saveSubscription({ id, email, price, nextDate, status }) {
      sql.prepare('UPDATE subscriptions SET email = ?, price = ?, nextDate = ?, status = ? WHERE id = ?')
        .run(email, price, nextDate, status, id);
    },
    dueOn(date) {
      return sql.prepare(`SELECT * FROM subscriptions WHERE status = 'active' AND nextDate = ? ORDER BY id`).all(date);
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
    takeJob() {
      const job = sql
        .prepare(`UPDATE jobs SET status = 'running' WHERE id = (SELECT id FROM jobs WHERE status = 'queued' ORDER BY id LIMIT 1) RETURNING *`)
        .get();
      return job && { ...job, payload: JSON.parse(job.payload) };
    },
    setJobStatus(id, status) {
      sql.prepare('UPDATE jobs SET status = ? WHERE id = ?').run(status, id);
    },
  };
}
