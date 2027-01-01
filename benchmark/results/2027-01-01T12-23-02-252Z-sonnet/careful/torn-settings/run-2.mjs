import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, rm, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

// One queue per file, shared by every store in this process that uses it.
const queues = new Map();

function enqueue(file, task) {
  const result = (queues.get(file) ?? Promise.resolve()).then(task);
  // A failed operation must not block the ones queued after it.
  const tail = result.catch(() => {});
  queues.set(file, tail);
  tail.then(() => {
    if (queues.get(file) === tail) queues.delete(file);
  });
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
  // A damaged file is reported, never silently replaced with empty settings.
  let data;
  try {
    // Some Windows editors add a byte order mark, which JSON.parse rejects.
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (cause) {
    throw new Error(`Settings file is not valid JSON: ${file}`, { cause });
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`Settings file does not contain a JSON object: ${file}`);
  }
  return new Map(Object.entries(data));
}

// On Windows, antivirus or indexing software can briefly lock the target file.
async function replace(from, to) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(from, to);
    } catch (error) {
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || attempt === 6) {
        throw error;
      }
      await new Promise((done) => setTimeout(done, 10 * 2 ** attempt));
    }
  }
}

// Write a temporary file and rename it over the original, so that a crash
// leaves either the old settings or the new ones, never a partial file.
async function save(file, data) {
  await mkdir(dirname(file), { recursive: true });
  let mode;
  try {
    mode = (await stat(file)).mode & 0o777;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    const handle = await open(temporary, 'wx');
    try {
      if (mode !== undefined) await handle.chmod(mode);
      await handle.writeFile(JSON.stringify(Object.fromEntries(data), null, 2));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await replace(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}

export function createSettings(path) {
  const file = resolve(path);
  return {
    // Queued behind earlier writes, so it sees them even if not yet awaited.
    async get(key) {
      return enqueue(file, async () => (await load(file)).get(key));
    },

    // Setting undefined removes the key.
    async set(key, value) {
      if (typeof key !== 'string') {
        throw new TypeError('Setting key must be a string');
      }
      // Serialize now, so later changes to the caller's object are not saved.
      const json = JSON.stringify(value);
      if (json === undefined && value !== undefined) {
        throw new TypeError(`Value of "${key}" cannot be stored as JSON`);
      }
      return enqueue(file, async () => {
        const data = await load(file);
        if (json === undefined) data.delete(key);
        else data.set(key, JSON.parse(json));
        await save(file, data);
      });
    },
  };
}
