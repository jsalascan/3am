import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

// One queue per file, shared by every settings object in this process.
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
    if (error.code === 'ENOENT') return {};
    throw error;
  }
  // A damaged file throws here, so set() never overwrites it with empty settings.
  const data = JSON.parse(text);
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`Settings file does not contain a JSON object: ${file}`);
  }
  return data;
}

// Write a temporary file and rename it over the target, so that a crash
// mid-write leaves the previous settings intact.
async function save(file, data) {
  await mkdir(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  try {
    const handle = await open(temp, 'w');
    try {
      await handle.writeFile(JSON.stringify(data, null, 2));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temp, file);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

export function createSettings(path) {
  const file = resolve(path);

  return {
    get(key) {
      return enqueue(file, async () => {
        const data = await load(file);
        return Object.hasOwn(data, key) ? data[key] : undefined;
      });
    },

    // Setting a key to undefined removes it.
    async set(key, value) {
      // Serialize now, so later changes to the caller's object are not picked up.
      const json = JSON.stringify(value);
      if (json === undefined && value !== undefined) {
        throw new TypeError(`Setting "${key}" cannot be stored as JSON`);
      }
      return enqueue(file, async () => {
        const entries = new Map(Object.entries(await load(file)));
        if (json === undefined) entries.delete(String(key));
        else entries.set(String(key), JSON.parse(json));
        await save(file, Object.fromEntries(entries));
      });
    },
  };
}
