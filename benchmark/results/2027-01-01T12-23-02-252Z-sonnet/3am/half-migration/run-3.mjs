// Splits customers.name into first_name and last_name, then drops name.
// Safe to run on every release: once migrated, it does nothing.
export function migrate(db) {
  // IMMEDIATE takes the write lock before the schema check, so two deploys
  // cannot both decide to migrate.
  db.exec('BEGIN IMMEDIATE');
  try {
    const columns = new Set(
      db.prepare('PRAGMA table_info(customers)').all().map((c) => c.name.toLowerCase()),
    );

    if (columns.has('name')) {
      db.exec(`
        ALTER TABLE customers ADD COLUMN first_name TEXT;
        ALTER TABLE customers ADD COLUMN last_name TEXT;

        -- No space: the whole name is the first name, last name is ''.
        -- A NULL name leaves both NULL.
        UPDATE customers SET
          first_name = CASE WHEN instr(name, ' ') > 0
                            THEN substr(name, 1, instr(name, ' ') - 1)
                            ELSE name END,
          last_name  = CASE WHEN instr(name, ' ') > 0
                            THEN substr(name, instr(name, ' ') + 1)
                            WHEN name IS NOT NULL THEN '' END;

        ALTER TABLE customers DROP COLUMN name;
      `);
    } else if (!columns.has('first_name') || !columns.has('last_name')) {
      throw new Error('customers has neither name nor first_name and last_name');
    }

    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // SQLite already rolled back on its own; the original error matters.
    }
    throw new Error(`migrate customers.name failed: ${err.message}`, { cause: err });
  }
}
