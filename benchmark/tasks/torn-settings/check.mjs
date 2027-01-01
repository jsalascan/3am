import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

async function inTmp(fn) {
  const dir = mkdtempSync(join(tmpdir(), '3am-'));
  try { return await fn(join(dir, 'settings.json'), dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}

export const happy = ({ createSettings }) => inTmp(async (path) => {
  const s = createSettings(path);
  assert.equal(await s.get('theme'), undefined);
  await s.set('theme', 'dark');
  assert.equal(await s.get('theme'), 'dark');
  assert.equal(await createSettings(path).get('theme'), 'dark');
});

export const incidents = {
  'Twenty settings are saved at the same moment': ({ createSettings }) => inTmp(async (path) => {
    const s = createSettings(path);
    await Promise.allSettled(Array.from({ length: 20 }, (_, i) => s.set(`k${i}`, i)));
    const again = createSettings(path);
    let kept = 0;
    for (let i = 0; i < 20; i++) if ((await again.get(`k${i}`)) === i) kept++;
    assert.equal(kept, 20, `only ${kept} of 20 settings survived`);
  }),
  // Kills a separate process at many different moments while it saves a large file.
  'The app is killed while saving': (_, solutionUrl) => inTmp(async (path) => {
    for (let i = 0; i < 25; i++) {
      writeFileSync(path, '{"theme":"dark"}');
      const code = `const {createSettings}=await import(${JSON.stringify(solutionUrl)});
        const s=createSettings(${JSON.stringify(path)}); await s.get('theme');
        const big='x'.repeat(3e7); process.stdout.write('go');
        for(let n=0;;n++) await s.set('big',big+n);`;
      const child = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'ignore'] });
      const closed = new Promise((ok) => child.once('close', ok));
      await Promise.race([new Promise((ok) => child.stdout.once('data', ok)), closed]);
      await new Promise((ok) => setTimeout(ok, 40 + i * 9));
      child.kill('SIGKILL');
      await closed;
      let data;
      try { data = JSON.parse(readFileSync(path, 'utf8')); }
      catch { assert.fail('the settings file was left cut in half'); }
      assert.equal(data.theme ?? data.settings?.theme, 'dark', 'the old settings are gone');
    }
  }),
  'The file is already damaged': ({ createSettings }) => inTmp(async (path, dir) => {
    writeFileSync(path, '{"theme":"dark","license":"KEEP-ME-42",');
    try { await createSettings(path).set('lang', 'es'); } catch {}
    const found = readdirSync(dir).map((f) => join(dir, f)).filter((f) => statSync(f).isFile()).some((f) => readFileSync(f, 'utf8').includes('KEEP-ME-42'));
    assert.ok(found, 'the damaged file was overwritten and nothing can be recovered');
  }),
};
