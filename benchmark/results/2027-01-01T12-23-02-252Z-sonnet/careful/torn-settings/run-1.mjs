import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

// One queue per file, shared by every settings object in this process,
// so that overlapping set() calls cannot overwrite each other's changes.
const queues = new Map();

function enqueue(file, task) {
  const result = (queues.get(file) ?? Promise.resolve()).then(task);
  // A failed operation is reported to its caller but must not block later ones.
  const tail = result.catch(() => {});
  queues.set(file, tail);
  tail.then(() => {
    if (queues.get(file) === tail) queues.delete(file);
  });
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

  // A damaged file is an error, not an empty one: treating it as empty would
  // make the next set() erase all of the user's settings.
  let data;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, '')); // some editors add a BOM
  } catch (error) {
    throw new Error(`Settings file is not valid JSON: ${file}`, { cause: error });
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`Settings file does not contain a JSON object: ${file}`);
  }
  return new Map(Object.entries(data));
}

// On Windows, rename fails while another program (antivirus, indexer) has the
// target open. This usually clears quickly, so retry a few times.
async function replace(source, target) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(source, target);
    } catch (error) {
      if (attempt >= 6 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      await new Promise((done) => setTimeout(done, 10 * 2 ** attempt));
    }
  }
}

// Write a temporary file and rename it over the old one, so that a crash
// part-way through leaves the previous settings intact.
async function save(file, data) {
  await mkdir(dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    const handle = await open(temporary, 'wx');
    try {
      await handle.writeFile(JSON.stringify(Object.fromEntries(data), null, 2), 'utf8');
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

function assertKey(key) {
  if (typeof key !== 'string') throw new TypeError('Settings key must be a string');
}

export function createSettings(path) {
  const file = resolve(path);

  return {
    // Queued behind earlier set() calls, so it sees their values.
    async get(key) {
      assertKey(key);
      return enqueue(file, async () => (await load(file)).get(key));
    },

    // Setting a key to undefined removes it.
    async set(key, value) {
      assertKey(key);
      // Serialize now, so later changes to the caller's object are not saved.
      const json = JSON.stringify(value);
      if (json === undefined && value !== undefined) {
        throw new TypeError(`Value for "${key}" cannot be stored as JSON`);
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
