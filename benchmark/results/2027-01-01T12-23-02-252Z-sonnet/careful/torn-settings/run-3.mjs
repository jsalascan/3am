import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

// One queue per file, shared by every store in this process, so that two parts
// of the app calling createSettings() on the same path cannot lose updates.
const queues = new Map();

function enqueue(file, task) {
  const result = (queues.get(file) ?? Promise.resolve()).then(task);
  // A failed operation rejects for its caller but must not block later ones.
  const tail = result.catch(() => {}).then(() => {
    if (queues.get(file) === tail) queues.delete(file);
  });
  queues.set(file, tail);
  return result;
}

// A Map keeps keys such as "__proto__" or "toString" from behaving specially.
async function load(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return new Map();
    throw error;
  }

  // Never treat a damaged file as empty: the next set() would erase it.
  let data;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (cause) {
    throw new Error(`Settings file is not valid JSON: ${file}`, { cause });
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`Settings file does not contain a JSON object: ${file}`);
  }
  return new Map(Object.entries(data));
}

// On Windows, antivirus or indexing software can briefly lock the target.
async function replace(from, to) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(from, to);
    } catch (error) {
      const locked = ['EPERM', 'EACCES', 'EBUSY'].includes(error.code);
      if (!locked || attempt === 6) throw error;
      await new Promise((done) => setTimeout(done, 10 * 2 ** attempt));
    }
  }
}

// Write a temporary file, flush it, then rename it over the original, so a
// crash mid-save leaves either the old settings or the new ones.
async function save(file, settings) {
  await mkdir(dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    const handle = await open(temporary, 'wx');
    try {
      await handle.writeFile(JSON.stringify(Object.fromEntries(settings), null, 2));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await replace(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {});
    throw error;
  }
}

export function createSettings(path) {
  const file = resolve(path);

  return {
    // Queued behind earlier set() calls, so it sees their values.
    async get(key) {
      return enqueue(file, async () => (await load(file)).get(String(key)));
    },

    async set(key, value) {
      // Serialize now, so later mutation of the object does not affect the save.
      const json = JSON.stringify(value);
      if (json === undefined) {
        throw new TypeError(`Setting "${String(key)}" has a value that cannot be stored as JSON`);
      }
      const name = String(key);
      return enqueue(file, async () => {
        const settings = await load(file);
        settings.set(name, JSON.parse(json));
        await save(file, settings);
      });
    },
  };
}
