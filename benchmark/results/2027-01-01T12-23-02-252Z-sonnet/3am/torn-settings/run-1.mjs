import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

// One queue per file, shared by every createSettings() in this process.
const queues = new Map();

function enqueue(file, task) {
  const result = (queues.get(file) ?? Promise.resolve()).then(task);
  // The caller gets the failure through `result`; the next task must still run.
  queues.set(file, result.catch(() => {}));
  return result;
}

async function load(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return new Map();
    throw error;
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    // The parser's message quotes the file, which may hold secrets, so drop it.
    throw new Error(`settings: ${file} is not valid JSON`);
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`settings: ${file} does not contain a JSON object`);
  }
  // A Map keeps keys such as "constructor" or "__proto__" ordinary.
  return new Map(Object.entries(data));
}

// Write a temporary file, then rename it, so a crash never leaves half a file.
async function save(file, settings) {
  const temporary = `${file}.${process.pid}.tmp`;
  await mkdir(dirname(file), { recursive: true });
  try {
    const handle = await open(temporary, 'w');
    try {
      await handle.writeFile(JSON.stringify(Object.fromEntries(settings), null, 2));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {}); // keep the original error
    throw error;
  }
}

function toJson(key, value) {
  const json = JSON.stringify(value, (_, item) => {
    // JSON would silently turn NaN and Infinity into null.
    if (typeof item === 'number' && !Number.isFinite(item)) {
      throw new TypeError(`settings: "${key}" contains ${item}, which JSON cannot store`);
    }
    return item;
  });
  if (json === undefined) {
    throw new TypeError(`settings: "${key}" has a value JSON cannot store (${typeof value})`);
  }
  return json;
}

export function createSettings(path) {
  const file = resolve(path);

  return {
    // Queued too, so a get() sees every set() called before it.
    get(key) {
      return enqueue(file, async () => (await load(file)).get(key));
    },

    async set(key, value) {
      // Copy now: the caller may change the object while the write is waiting.
      const json = toJson(key, value);
      await enqueue(file, async () => {
        const settings = await load(file);
        settings.set(key, JSON.parse(json));
        await save(file, settings);
      });
    },
  };
}
