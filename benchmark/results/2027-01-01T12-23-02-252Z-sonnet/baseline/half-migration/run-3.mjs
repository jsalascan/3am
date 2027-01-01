/**
 * Splits customers.name into first_name and last_name at the first space.
 * Safe to run on every deploy: does nothing once `name` is gone, and either
 * applies completely or not at all.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 */
export function migrate(db) {
  // IMMEDIATE takes the write lock before the schema check, so two concurrent
  // deploys cannot both decide that the migration is needed.
  db.exec('BEGIN IMMEDIATE');
  try {
    const columns = db.prepare('PRAGMA table_info(customers)').all();
    if (columns.some((column) => column.name === 'name')) {
      // A name without a space gets an empty last_name; NULL stays NULL in both.
      db.exec(`
        ALTER TABLE customers ADD COLUMN first_name TEXT;
        ALTER TABLE customers ADD COLUMN last_name TEXT;
        UPDATE customers SET
          first_name = CASE WHEN instr(name, ' ') > 0
                            THEN substr(name, 1, instr(name, ' ') - 1)
                            ELSE name END,
          last_name  = CASE WHEN instr(name, ' ') > 0
                            THEN substr(name, instr(name, ' ') + 1)
                            WHEN name IS NOT NULL THEN '' END;
        ALTER TABLE customers DROP COLUMN name;
      `);
    }
    db.exec('COMMIT');
  } catch (error) {
    // Some errors (e.g. disk full) already roll back on their own.
    if (db.isTransaction !== false) db.exec('ROLLBACK');
    throw error;
  }
}
