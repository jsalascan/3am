import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

// One queue per file, shared by every createSettings() of that file in this process.
const queues = new Map();

export function createSettings(path) {
  const file = resolve(path);

  async function load() {
    let text;
    try {
      text = await readFile(file, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return {}; // first run
      throw new Error(`settings: cannot read ${file}: ${error.message}`, { cause: error });
    }
    // A damaged file must not be treated as empty: the next set() would erase it.
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      // The parser's message quotes the file content, so it is not included.
      throw new Error(`settings: ${file} is not valid JSON`);
    }
    if (data === null || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error(`settings: ${file} does not contain a JSON object`);
    }
    return data;
  }

  // Write a temporary file, then rename it, so a crash never leaves half a file.
  async function save(data) {
    const temporary = `${file}.${process.pid}.tmp`;
    try {
      await mkdir(dirname(file), { recursive: true });
      const handle = await open(temporary, 'w');
      try {
        await handle.writeFile(JSON.stringify(data, null, 2));
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(temporary, file);
    } catch (error) {
      // Best effort cleanup: the write error below is the one that matters.
      await rm(temporary, { force: true }).catch(() => {});
      throw new Error(`settings: cannot write ${file}: ${error.message}`, { cause: error });
    }
  }

  // Runs the tasks one at a time. A failed task does not block the ones after it.
  function enqueue(task) {
    const result = (queues.get(file) ?? Promise.resolve()).then(task);
    queues.set(file, result.catch(() => {})); // the caller still gets the error
    return result;
  }

  return {
    get(key) {
      return enqueue(async () => {
        const data = await load();
        return Object.hasOwn(data, key) ? data[key] : undefined;
      });
    },

    async set(key, value) {
      // Copied now, so later changes to the caller's object are not saved.
      // JSON would silently turn NaN into null and drop undefined or functions.
      const json = JSON.stringify(value, (_, item) => {
        if (typeof item === 'number' && !Number.isFinite(item)) {
          throw new TypeError(`settings: "${key}" contains ${item}, which JSON cannot store`);
        }
        return item;
      });
      if (json === undefined) {
        throw new TypeError(`settings: "${key}" has a value that JSON cannot store`);
      }
      await enqueue(async () => {
        const entries = new Map(Object.entries(await load()));
        entries.set(String(key), JSON.parse(json));
        await save(Object.fromEntries(entries));
      });
    },
  };
}
