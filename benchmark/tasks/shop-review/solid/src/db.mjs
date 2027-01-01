import { DatabaseSync } from 'node:sqlite';

export function openDb(file) {
  const sql = new DatabaseSync(file);
  sql.exec('PRAGMA busy_timeout = 5000');
  sql.exec(`
    CREATE TABLE IF NOT EXISTS products (sku TEXT PRIMARY KEY, price INTEGER NOT NULL, stock INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cartId TEXT NOT NULL UNIQUE, sku TEXT NOT NULL, qty INTEGER NOT NULL, amount INTEGER NOT NULL,
      email TEXT NOT NULL, status TEXT NOT NULL, chargeId TEXT, createdAt INTEGER NOT NULL
    );
  `);

  return {
    sql,
    addProduct({ sku, price, stock }) {
      sql.prepare('INSERT INTO products (sku, price, stock) VALUES (?, ?, ?)').run(sku, price, stock);
    },
    getProduct(sku) {
      const product = sql.prepare('SELECT * FROM products WHERE sku = ?').get(sku);
      if (!product) throw new Error(`Unknown product ${sku}`);
      return product;
    },
    transaction(work) {
      sql.exec('BEGIN IMMEDIATE');
      try { const result = work(); sql.exec('COMMIT'); return result; }
      catch (error) { if (sql.isTransaction) sql.exec('ROLLBACK'); throw error; }
    },
    // False when there are not enough units. The check and the change are one step.
    takeStock(sku, qty) {
      return sql.prepare('UPDATE products SET stock = stock - ? WHERE sku = ? AND stock >= ?').run(qty, sku, qty).changes === 1;
    },
    returnStock(sku, qty) {
      sql.prepare('UPDATE products SET stock = stock + ? WHERE sku = ?').run(qty, sku);
    },
    orderOfCart(cartId) {
      return sql.prepare('SELECT * FROM orders WHERE cartId = ?').get(cartId);
    },
    createOrder({ cartId, sku, qty, amount, email, createdAt }) {
      const { lastInsertRowid } = sql
        .prepare(`INSERT INTO orders (cartId, sku, qty, amount, email, status, createdAt) VALUES (?, ?, ?, ?, ?, 'pending', ?)`)
        .run(cartId, sku, qty, amount, email, createdAt);
      return Number(lastInsertRowid);
    },
    getOrder(id) {
      return sql.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    },
    // Moves the order only from one of the given states. False when somebody else moved it first.
    move(id, from, status, chargeId = null) {
      const marks = from.map(() => '?').join(', ');
      return sql.prepare(`UPDATE orders SET status = ?, chargeId = COALESCE(?, chargeId) WHERE id = ? AND status IN (${marks})`)
        .run(status, chargeId, id, ...from).changes === 1;
    },
    pendingBefore(time) {
      return sql.prepare(`SELECT * FROM orders WHERE status = 'pending' AND createdAt < ? ORDER BY id`).all(time);
    },
  };
}
