// Asks Claude Code to solve every task with and without 3am, and scores the results.
// node benchmark/run.mjs --model sonnet --runs 3 --task shop-review,billing-review
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { guard } from './guard.mjs';
import { isReview, score, tasks, print } from './score.mjs';

const { values: o } = parseArgs({ options: {
  model: { type: 'string', default: 'sonnet' },
  runs: { type: 'string', default: '3' },
  task: { type: 'string' },
  parallel: { type: 'string', default: '3' },
} });
const runs = Number(o.runs), parallel = Number(o.parallel);
if (![runs, parallel].every((n) => Number.isInteger(n) && n > 0)) throw new Error('--runs and --parallel must be whole numbers above 0');
const chosen = o.task ? o.task.split(',') : tasks;
if (!chosen.every((t) => tasks.includes(t))) throw new Error(`Unknown task. Choose from: ${tasks.join(', ')}`);

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const skill = readFileSync(here('../skills/3am/SKILL.md'), 'utf8').replace(/^---[\s\S]*?---\s*/, '');
// "careful" is the fair rival: would one plain sentence do the same job as the skill?
const arms = {
  baseline: null,
  careful: 'Write robust, production-ready code and handle errors and edge cases.',
  '3am': skill,
};
// The drill leaves tests, so its rival is asked for them too.
const withTests = `${arms.careful} For every problem you fix, leave a test that fails without the fix.`;

// Without these, a run started from inside Claude Code would look like a nested session.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'CLAUDECODE' && k !== 'CLAUDE_CODE_ENTRYPOINT'));

function ask(prompt, system, cwd) {
  const args = ['-p', '--model', o.model, '--output-format', 'json', '--no-session-persistence',
    '--setting-sources', 'project', '--strict-mcp-config', '--disable-slash-commands',
    '--permission-mode', 'acceptEdits', '--allowedTools', 'Read,Write,Edit,Glob,Grep,Bash(node *),Bash(npm test*),Bash(ls *),Bash(git diff*),Bash(git status*)'];
  if (system) {
    const file = join(mkdtempSync(join(tmpdir(), '3am-sys-')), 'system.md');
    writeFileSync(file, system);
    args.push('--append-system-prompt-file', file);
  }
  return new Promise((ok) => {
    let out = '', err = '';
    const child = spawn(process.env.CLAUDE_BIN ?? 'claude', args, { cwd, env });
    const timer = setTimeout(() => child.kill('SIGKILL'), 30 * 60_000);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); ok({ error: e.message }); });
    child.on('close', () => {
      clearTimeout(timer);
      try { const r = JSON.parse(out); ok(r.is_error ? { error: r.result } : r); }
      catch { ok({ error: (err || out || 'no output, or stopped after 30 minutes').slice(0, 300) }); }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(prompt);
  });
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = here(`./results/${stamp}-${o.model.replace(/[^\w.-]/g, '_')}`);
const jobs = [];
for (let run = 1; run <= runs; run++)
  for (const task of chosen)
    for (const arm of Object.keys(arms)) jobs.push({ run, task, arm });
console.log(`${jobs.length} sessions of Claude Code with ${o.model}. This uses your own plan or API credit.`);

const results = [];
let failure;
async function worker() {
  for (let job; !failure && (job = jobs.shift());) {
    const cwd = mkdtempSync(join(tmpdir(), '3am-run-'));
    const review = isReview(job.task);
    const git = (...args) => execFileSync('git', ['-c', 'user.name=3am', '-c', 'user.email=3am@localhost', '-c', 'core.autocrlf=false', ...args], { cwd, encoding: 'utf8', maxBuffer: 1e8 });
    if (review) {
      cpSync(here(`./tasks/${job.task}/project`), cwd, { recursive: true });
      git('init', '-q'); git('add', '-A'); git('commit', '-q', '-m', 'project');
    }
    // In a review, 3am is asked for its drill. The others get the same request without that word.
    const prompt = review && job.arm === '3am' ? 'drill.md' : 'prompt.md';
    const answer = await ask(readFileSync(here(`./tasks/${job.task}/${prompt}`), 'utf8'), review && job.arm === 'careful' ? withTests : arms[job.arm], cwd);
    // A session that could not run is not a bad solution: stop instead of counting it.
    if (answer.error) { failure = answer.error; return; }
    const file = join(cwd, review ? 'src/index.mjs' : 'solution.mjs');
    let code = null;
    if (review) { git('add', '-A'); code = git('diff', '--cached'); }
    else if (existsSync(file)) code = readFileSync(file, 'utf8');
    const s = await score(job.task, file);
    const g = review ? await guard(job.task, cwd) : null;
    results.push({ ...job, ...s, review, ...(g && { guarded: g.guarded, tests: g.tests, unusableTests: g.unusable, open: g.results.filter((x) => !x.ok).map((x) => x.name) }), minutes: Math.round(answer.duration_ms / 6000) / 10, lines: !code ? 0 : review ? code.split('\n').filter((l) => /^\+(?!\+\+)/.test(l)).length : code.trim().split('\n').length, cost: answer.total_cost_usd ?? null });
    const dir = join(outDir, job.arm, job.task);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `run-${job.run}.${review ? 'patch' : 'mjs'}`), code || '// The agent did not write anything\n');
    if (review) writeFileSync(join(dir, `run-${job.run}.md`), `${answer.result}\n`);
    console.log(`\n[${job.arm}, run ${job.run}]`); print(s);
    if (g) console.log(`  Its tests would catch ${g.guarded} of ${g.total} if they came back`);
  }
}
await Promise.all(Array.from({ length: parallel }, worker));
if (failure) { console.error(`\nStopped, nothing to publish. Claude Code said: ${failure}`); process.exit(1); }

const sum = (rows, k) => rows.reduce((a, r) => a + (r[k] ?? 0), 0);
const share = (rows, k) => { const [n, t] = [sum(rows, k), sum(rows, 'total')]; return `${n} of ${t} (${Math.round((100 * n) / t)}%)`; };
const table = (kind) => {
  const row = (cells) => `| ${cells.join(' | ')} |`;
  const head = ['Setup', 'Incidents survived', ...(kind ? ['Would be caught by its tests'] : []), 'Basic case works', 'Lines on average', 'Cost'];
  return [row(head), row(head.map(() => '---')), ...Object.keys(arms).map((arm) => {
    const rows = results.filter((r) => r.arm === arm && r.review === kind);
    return row([arm, share(rows, 'survived'), ...(kind ? [share(rows, 'guarded')] : []), `${rows.filter((r) => r.works).length} of ${rows.length}`,
      Math.round(sum(rows, 'lines') / rows.length), `$${sum(rows, 'cost').toFixed(2)}`]);
  }), ''];
};
const report = [`# ${o.model}, ${runs} run(s) per task`, ''];
if (chosen.some((t) => !isReview(t))) report.push('## Writing new code', '', ...table(false));
if (chosen.some(isReview)) report.push('## Reviewing a project', '', ...table(true));
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'report.md'), report.join('\n'));
writeFileSync(join(outDir, 'results.json'), JSON.stringify({ model: o.model, runs, date: new Date().toISOString(), results }, null, 2));
console.log(`\n${report.join('\n')}\nSaved in ${outDir}`);
