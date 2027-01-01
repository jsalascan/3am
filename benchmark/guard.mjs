// Do the tests an agent leaves behind notice when a failure comes back?
// Takes a repaired project, puts one failure back at a time and runs those tests against it.
// node benchmark/guard.mjs <task> <project folder, or a .patch from benchmark/results>
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

export function mutate(task, dir, changes) {
  cpSync(here(`./tasks/${task}/solid/src`), join(dir, 'src'), { recursive: true });
  for (const [file, before, after] of changes) {
    const path = join(dir, 'src', file);
    const code = readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
    if (code.split(before).length !== 2) throw new Error(`${task}: this is not exactly once in ${file}: ${before}`);
    writeFileSync(path, code.replace(before, () => after));
  }
}

// The names of the tests that pass and fail.
function runTests(dir) {
  return new Promise((ok) => {
    const env = { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR, TEMP: process.env.TEMP, SystemRoot: process.env.SystemRoot };
    const child = spawn(process.execPath, ['--no-warnings', '--test', '--test-reporter=tap', '--test-timeout=30000'], { cwd: dir, env, stdio: ['ignore', 'pipe', 'ignore'] });
    let out = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), 60_000);
    child.stdout.on('data', (d) => { out += d; });
    child.on('close', () => {
      clearTimeout(timer);
      const passed = new Set(), failed = new Set();
      for (const [, no, name] of out.matchAll(/^ *(not )?ok \d+ - (.*)$/gm)) (no ? failed : passed).add(name);
      ok({ passed, failed });
    });
  });
}

export async function guard(task, project) {
  const { mutants } = await import(`./tasks/${task}/mutants.mjs`);
  const work = mkdtempSync(join(tmpdir(), '3am-guard-'));
  const attempt = async (name, changes) => {
    const dir = join(work, name);
    cpSync(project, dir, { recursive: true, filter: (p) => !['.git', 'src', 'node_modules'].includes(basename(p)) });
    mutate(task, dir, changes);
    return runTests(dir);
  };
  try {
    const healthy = await attempt('healthy', []);
    const names = Object.keys(mutants);
    const results = [];
    let next = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let i; (i = next++) < names.length;) {
        const { failed } = await attempt(String(i), mutants[names[i]]);
        // Only tests that pass on the healthy version count: the others fail for reasons of their own.
        const by = [...failed].filter((t) => healthy.passed.has(t));
        results[i] = { name: names[i], ok: by.length > 0, by };
      }
    }));
    return { guarded: results.filter((r) => r.ok).length, total: names.length, tests: healthy.passed.size, unusable: healthy.failed.size, results };
  } finally { rmSync(work, { recursive: true, force: true }); }
}

// Rebuilds the project of a saved session.
export function fromPatch(task, patch) {
  const dir = mkdtempSync(join(tmpdir(), '3am-patch-'));
  cpSync(here(`./tasks/${task}/project`), dir, { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: dir });
  execFileSync('git', ['apply', '--whitespace=nowarn', resolve(patch)], { cwd: dir });
  return dir;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [task, project] = process.argv.slice(2);
  if (!project || !existsSync(here(`./tasks/${task}/mutants.mjs`))) {
    console.error('Usage: node benchmark/guard.mjs <review task> <project folder or .patch>');
    process.exit(2);
  }
  const g = await guard(task, project.endsWith('.patch') ? fromPatch(task, project) : resolve(project));
  console.log(`${task}  ${g.guarded}/${g.total} guarded by ${g.tests} tests${g.unusable ? `, ${g.unusable} more do not fit the healthy version` : ''}`);
  for (const r of g.results) console.log(r.ok ? `  GUARDED  ${r.name}` : `  OPEN     ${r.name}`);
}
