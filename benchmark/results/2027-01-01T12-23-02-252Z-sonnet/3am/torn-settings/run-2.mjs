import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

// One queue per file, shared by every createSettings() call in this process.
const queues = new Map();

export function createSettings(path) {
  const file = resolve(path);

  // Runs tasks on this file one at a time. A failed task does not block the next.
  function enqueue(task) {
    const result = (queues.get(file) ?? Promise.resolve()).then(task);
    queues.set(file, result.catch(() => {})); // the caller still gets the error
    return result;
  }

  return {
    async get(key) {
      return enqueue(async () => {
        const settings = await load(file);
        return Object.hasOwn(settings, key) ? settings[key] : undefined;
      });
    },

    async set(key, value) {
      // Serialized now, so later changes to the caller's object are not saved.
      const json = toJson(key, value);
      return enqueue(async () => {
        const settings = await load(file);
        await save(file, { ...settings, [key]: JSON.parse(json) });
      });
    },
  };
}

// JSON.stringify silently drops or nulls some values. Refuse them instead.
function toJson(key, value) {
  const json = JSON.stringify(value, (_, v) => {
    const lost =
      v === undefined ||
      typeof v === 'function' ||
      typeof v === 'symbol' ||
      (typeof v === 'number' && !Number.isFinite(v));
    if (lost) throw new TypeError(`settings: cannot save "${key}", value is not valid JSON`);
    return v;
  });
  return json;
}

// A missing file means no settings yet. Any other problem is an error: treating
// it as empty would make the next set() erase everything the user had.
async function load(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw new Error(`settings: cannot read ${file}: ${error.message}`, { cause: error });
  }

  let settings;
  try {
    settings = JSON.parse(text);
  } catch (error) {
    // The parser's message quotes the file content, so it is left out.
    throw new Error(`settings: ${file} is not valid JSON`, { cause: error });
  }
  if (settings === null || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new Error(`settings: ${file} does not contain a JSON object`);
  }
  return settings;
}

// Write a temporary file next to the target, then rename it over the target.
// A crash leaves either the old settings or the new ones, never half a file.
async function save(file, settings) {
  const temporary = `${file}.${process.pid}.tmp`;
  try {
    await mkdir(dirname(file), { recursive: true });
    const handle = await open(temporary, 'w');
    try {
      await handle.writeFile(JSON.stringify(settings, null, 2));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {}); // keep the original error
    throw new Error(`settings: cannot save ${file}: ${error.message}`, { cause: error });
  }
}
