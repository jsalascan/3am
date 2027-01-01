// Proves the benchmark can tell fragile code from solid code, without calling any AI.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mutate } from './guard.mjs';
import { check, entry, isReview, score, tasks, print } from './score.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const rules = read('../skills/3am/SKILL.md').replace(/^---[\s\S]*?---\s*/, '').split('## The drill')[0].trim();
if (rules !== read('../3am.md').trim()) { console.error('3am.md does not match the rules in skills/3am/SKILL.md.'); process.exit(1); }

let bad = false;
const totals = { fragile: [0, 0], solid: [0, 0] };
// Each mutant must work and bring back its own failure, or it would measure nothing.
let mutantCount = 0;
const mutantsDone = Promise.all(tasks.filter(isReview).map(async (task) => {
  const { mutants } = await import(`./tasks/${task}/mutants.mjs`);
  const { incidents } = await import(`./tasks/${task}/check.mjs`);
  for (const name of Object.keys(incidents)) {
    const dir = mkdtempSync(join(tmpdir(), '3am-mutant-'));
    writeFileSync(join(dir, 'package.json'), '{ "type": "module" }');
    mutate(task, dir, mutants[name]);
    const file = join(dir, 'src', 'index.mjs');
    const [happy, incident] = await Promise.all([check(task, file, 'happy'), check(task, file, name)]);
    mutantCount++;
    if (!happy.ok || incident.ok) { bad = true; console.error(`${task}: the mutant for "${name}" ${happy.ok ? 'survives' : `is broken: ${happy.why}`}`); }
    rmSync(dir, { recursive: true, force: true });
  }
}));

const scores = Object.fromEntries(['fragile', 'solid'].map((kind) => [kind, Promise.all(tasks.map((task) => score(task, entry(task, kind))))]));
for (const kind of ['fragile', 'solid']) {
  console.log(`\n=== ${kind} ===`);
  for (const r of await scores[kind]) {
    print(r);
    totals[kind][0] += r.survived; totals[kind][1] += r.total;
    if (!r.works || (kind === 'solid' ? r.survived !== r.total : r.survived === r.total)) bad = true;
  }
}
await mutantsDone;
console.log(`\n${mutantCount} mutants   fragile ${totals.fragile.join('/')}   solid ${totals.solid.join('/')}`);
if (bad) { console.error('The benchmark does not separate fragile from solid code.'); process.exit(1); }
