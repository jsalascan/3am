// Scores one solution: node benchmark/score.mjs <task> <file>
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { existsSync, readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { resolve } from 'node:path';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
export const tasks = readdirSync(here('./tasks')).sort();
// Some tasks ask for one new file. The review tasks start from a whole project with failures in it.
export const isReview = (task) => existsSync(here(`./tasks/${task}/project`));
export const entry = (task, kind) => here(isReview(task)
  ? `./tasks/${task}/${kind === 'solid' ? 'solid' : 'project'}/src/index.mjs`
  : `./tasks/${task}/${kind}.mjs`);

// Too many at once would make a slow machine fail checks that depend on a deadline.
let free = Math.max(4, availableParallelism() * 2);
const queue = [];
const turn = () => (free > 0 ? (free--, undefined) : new Promise((ok) => queue.push(ok)));
const leave = () => { const next = queue.shift(); if (next) next(); else free++; };

export async function check(task, file, name) {
  await turn();
  return new Promise((ok) => {
    // Generated code gets no environment variables, so it cannot read your keys from there.
    const child = fork(here('./incident.mjs'), [task, file, name], {
      env: { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR, TEMP: process.env.TEMP, SystemRoot: process.env.SystemRoot },
      execArgv: ['--no-warnings'], stdio: 'ignore', serialization: 'json',
    });
    let result;
    const timer = setTimeout(() => { result = { ok: false, why: 'no answer after 90s' }; child.kill('SIGKILL'); }, 90_000);
    child.on('message', (m) => { result ??= m; });
    child.on('error', (e) => { result ??= { ok: false, why: e.message }; });
    child.on('close', () => { clearTimeout(timer); leave(); ok({ name, ...(result ?? { ok: false, why: 'the process crashed' }) }); });
  });
}

export async function score(task, file) {
  const { incidents } = await import(`./tasks/${task}/check.mjs`);
  const happy = await check(task, file, 'happy');
  const names = Object.keys(incidents);
  // Code that does not work cannot survive anything.
  const results = happy.ok
    ? await Promise.all(names.map((n) => check(task, file, n)))
    : names.map((name) => ({ name, ok: false, why: `basic case fails: ${happy.why}` }));
  return { task, works: happy.ok, survived: results.filter((r) => r.ok).length, total: names.length, results };
}

export function print({ task, survived, total, results }) {
  console.log(`\n${task}  ${survived}/${total}`);
  for (const r of results) console.log(r.ok ? `  ASLEEP  ${r.name}` : `  PAGED   ${r.name}: ${r.why}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [task, file] = process.argv.slice(2);
  if (!tasks.includes(task) || !file) {
    console.error(`Usage: node benchmark/score.mjs <task> <file>\nTasks: ${tasks.join(', ')}`);
    process.exit(2);
  }
  print(await score(task, resolve(file)));
}
