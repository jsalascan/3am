// Proves the benchmark can tell fragile code from solid code, without calling any AI.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { score, tasks, print } from './score.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const rules = read('../skills/3am/SKILL.md').replace(/^---[\s\S]*?---\s*/, '').split('## The drill')[0].trim();
if (rules !== read('../3am.md').trim()) { console.error('3am.md does not match the rules in skills/3am/SKILL.md.'); process.exit(1); }

let bad = false;
const totals = { fragile: [0, 0], solid: [0, 0] };
for (const kind of ['fragile', 'solid']) {
  console.log(`\n=== ${kind} ===`);
  for (const task of tasks) {
    const r = await score(task, fileURLToPath(new URL(`./tasks/${task}/${kind}.mjs`, import.meta.url)));
    print(r);
    totals[kind][0] += r.survived; totals[kind][1] += r.total;
    if (!r.works || (kind === 'solid' ? r.survived !== r.total : r.survived === r.total)) bad = true;
  }
}
console.log(`\nfragile ${totals.fragile.join('/')}   solid ${totals.solid.join('/')}`);
if (bad) { console.error('The benchmark does not separate fragile from solid code.'); process.exit(1); }
