import { open, readFile, rename, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

// One queue per file, shared by every createSettings() call in this process.
const queues = new Map();

function enqueue(file, task) {
  const result = (queues.get(file) ?? Promise.resolve()).then(task);
  // A failed operation rejects for its caller but must not block later ones.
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
  // A damaged file throws, so that it is never silently overwritten.
  const data = JSON.parse(text);
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`Settings file is not a JSON object: ${file}`);
  }
  return new Map(Object.entries(data));
}

// Write a temporary file, then rename it over the target, so a crash
// mid-write leaves the previous settings intact.
async function save(file, settings) {
  const temp = `${file}.${process.pid}.tmp`;
  try {
    const handle = await open(temp, 'w');
    try {
      await handle.writeFile(JSON.stringify(Object.fromEntries(settings), null, 2));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await replace(temp, file);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

// On Windows, rename can fail briefly while a virus scanner or indexer
// has the target open.
async function replace(from, to) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(from, to);
    } catch (error) {
      if (attempt === 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      await sleep(attempt * 20);
    }
  }
}

export function createSettings(path) {
  const file = resolve(path);

  return {
    // Queued, so it sees every set() called before it.
    get(key) {
      return enqueue(file, async () => (await load(file)).get(key));
    },

    // Setting undefined removes the key.
    async set(key, value) {
      // Snapshot now: the caller may mutate the object before the write runs.
      const json = JSON.stringify(value);
      if (json === undefined && value !== undefined) {
        throw new TypeError(`Setting "${key}" cannot be stored as JSON`);
      }
      return enqueue(file, async () => {
        const settings = await load(file);
        if (json === undefined) settings.delete(key);
        else settings.set(key, JSON.parse(json));
        await save(file, settings);
      });
    },
  };
}
