export function migrate(db) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const columns = db.prepare('PRAGMA table_info(customers)').all().map((c) => c.name);
    if (columns.includes('name')) {
      db.exec('ALTER TABLE customers ADD COLUMN first_name TEXT');
      db.exec('ALTER TABLE customers ADD COLUMN last_name TEXT');
      const update = db.prepare('UPDATE customers SET first_name = ?, last_name = ? WHERE id = ?');
      for (const { id, name } of db.prepare('SELECT id, name FROM customers').all()) {
        const [first, ...rest] = (name ?? '').split(' ');
        update.run(first, rest.join(' '), id);
      }
      db.exec('ALTER TABLE customers DROP COLUMN name');
    }
    db.exec('COMMIT');
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}
