import { readFile, rename, writeFile } from 'node:fs/promises';

export function createSettings(path) {
  let last = Promise.resolve();

  async function load() {
    let text;
    try { text = await readFile(path, 'utf8'); }
    catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
    try { return JSON.parse(text); }
    catch { throw new Error(`Settings file ${path} is damaged. It was left untouched.`); }
  }

  async function save(key, value) {
    const data = await load();
    data[key] = value;
    await writeFile(`${path}.tmp`, JSON.stringify(data));
    await rename(`${path}.tmp`, path);
  }

  return {
    async get(key) { return (await load())[key]; },
    // One save at a time, so none of them works on old data.
    set(key, value) {
      const next = last.then(() => save(key, value));
      last = next.catch(() => {});
      return next;
    },
  };
}
