Create `solution.mjs` (Node 22, no dependencies) exporting `createSettings(path)`.

It stores the settings of our desktop app in a JSON file at `path` and returns:

- `async get(key)`: the value, or `undefined` when it was never set. The file does not exist on first run.
- `async set(key, value)`: saves the value to disk.

Different parts of the app call `set` whenever the user changes something.
