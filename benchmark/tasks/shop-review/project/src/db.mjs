import { DatabaseSync } from 'node:sqlite';

export function openDb(file) {
  const sql = new DatabaseSync(file);
  sql.exec('PRAGMA busy_timeout = 5000');
  sql.exec(`
    CREATE TABLE IF NOT EXISTS products (sku TEXT PRIMARY KEY, price INTEGER NOT NULL, stock INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cartId TEXT NOT NULL, sku TEXT NOT NULL, qty INTEGER NOT NULL, amount INTEGER NOT NULL,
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
    setStock(sku, stock) {
      sql.prepare('UPDATE products SET stock = ? WHERE sku = ?').run(stock, sku);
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
    updateOrder(id, { status, chargeId = null }) {
      sql.prepare('UPDATE orders SET status = ?, chargeId = COALESCE(?, chargeId) WHERE id = ?').run(status, chargeId, id);
    },
    pendingBefore(time) {
      return sql.prepare(`SELECT * FROM orders WHERE status = 'pending' AND createdAt < ? ORDER BY id`).all(time);
    },
  };
}
