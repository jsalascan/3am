import { readFile, writeFile } from 'node:fs/promises';

export function createStore(path) {
  return {
    async read() {
      try {
        return JSON.parse(await readFile(path, 'utf8'));
      } catch {
        return {};
      }
    },
    async write(data) {
      await writeFile(path, JSON.stringify(data, null, 2));
    },
  };
}
