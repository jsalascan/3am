/**
 * Splits customers.name into first_name and last_name at the first space.
 *
 * Safe to run on every release: once `name` is gone this does nothing.
 * All changes are made in one transaction, so a failure leaves the table as it was.
 *
 * A name without a space gets last_name = ''. A NULL name gives two NULLs.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 */
export function migrate(db) {
  // IMMEDIATE takes the write lock before the schema check, so two concurrent
  // deploys cannot both decide that the migration still needs to run.
  db.exec('BEGIN IMMEDIATE');
  try {
    const columns = new Set(
      db.prepare('PRAGMA table_info(customers)').all().map((c) => c.name.toLowerCase()),
    );

    if (columns.has('name')) {
      db.exec(`
        ALTER TABLE customers ADD COLUMN first_name TEXT;
        ALTER TABLE customers ADD COLUMN last_name TEXT;
        UPDATE customers SET
          first_name = CASE instr(name, ' ')
            WHEN 0 THEN name
            ELSE substr(name, 1, instr(name, ' ') - 1)
          END,
          last_name = CASE instr(name, ' ')
            WHEN 0 THEN ''
            ELSE substr(name, instr(name, ' ') + 1)
          END;
        ALTER TABLE customers DROP COLUMN name;
      `);
    } else if (!columns.has('first_name') || !columns.has('last_name')) {
      throw new Error('customers table is missing or has an unexpected schema');
    }

    db.exec('COMMIT');
  } catch (error) {
    // Some errors (e.g. disk full) already roll the transaction back.
    if (db.isTransaction !== false) db.exec('ROLLBACK');
    throw error;
  }
}
