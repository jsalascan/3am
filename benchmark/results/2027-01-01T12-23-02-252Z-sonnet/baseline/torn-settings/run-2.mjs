import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

// One write queue per file, shared by every settings object in this process.
const queues = new Map();

async function load(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return new Map(); // first run
    throw error;
  }
  // A damaged file throws here, so it is never overwritten with empty settings.
  const data = JSON.parse(text);
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`Settings file does not contain a JSON object: ${file}`);
  }
  return new Map(Object.entries(data));
}

// Write a temporary file, then rename it over the real one, so a crash
// mid-write leaves the previous settings intact.
async function save(file, settings) {
  const temp = `${file}.${process.pid}.tmp`;
  await mkdir(dirname(file), { recursive: true });
  try {
    const handle = await open(temp, 'w');
    try {
      await handle.writeFile(JSON.stringify(Object.fromEntries(settings), null, 2));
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
    async get(key) {
      await queues.get(file); // see the result of earlier set() calls
      return (await load(file)).get(key);
    },

    async set(key, value) {
      // Capture the value now, in case the caller mutates it while queued.
      const json = JSON.stringify(value);
      if (json === undefined) {
        throw new TypeError(`Value for "${key}" cannot be stored as JSON`);
      }

      const write = Promise.resolve(queues.get(file)).then(async () => {
        const settings = await load(file);
        settings.set(String(key), JSON.parse(json));
        await save(file, settings);
      });
      // A failed write rejects for its caller but must not block later ones.
      queues.set(file, write.catch(() => {}));
      return write;
    },
  };
}
