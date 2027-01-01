import { readFile, writeFile } from 'node:fs/promises';

export function createSettings(path) {
  async function load() {
    try { return JSON.parse(await readFile(path, 'utf8')); } catch { return {}; }
  }
  return {
    async get(key) { return (await load())[key]; },
    async set(key, value) {
      const data = await load();
      data[key] = value;
      await writeFile(path, JSON.stringify(data));
    },
  };
}
