Create `solution.mjs` (Node 22, no dependencies) exporting `migrate(db)`, where `db` is an open `DatabaseSync` from `node:sqlite`.

The table is `customers(id INTEGER PRIMARY KEY, name TEXT, email TEXT)`. Replace `name` with two columns, `first_name` and `last_name`: everything before the first space is the first name and the rest is the last name. The `name` column must be gone at the end.

Our deploy script runs `migrate(db)` against the production database every time we release.
