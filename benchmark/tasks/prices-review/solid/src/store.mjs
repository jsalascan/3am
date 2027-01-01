import { readFile, rename, writeFile } from 'node:fs/promises';

export function createStore(path) {
  let last = Promise.resolve();

  async function read() {
    let text;
    try { text = await readFile(path, 'utf8'); }
    catch (error) { if (error.code === 'ENOENT') return {}; throw error; }
    try { return JSON.parse(text); }
    catch { throw new Error(`${path} is damaged. It was left untouched`); }
  }

  async function save(change, { replaceDamaged = false } = {}) {
    const data = await change(await read().catch((error) => { if (replaceDamaged) return {}; throw error; }));
    await writeFile(`${path}.tmp`, JSON.stringify(data, null, 2));
    await rename(`${path}.tmp`, path);
  }

  return {
    read,
    // One change at a time, so none of them works on old data.
    update(change, options) {
      const next = last.then(() => save(change, options));
      last = next.catch(() => {});
      return next;
    },
  };
}
