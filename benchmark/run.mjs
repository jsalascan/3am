// Asks Claude Code to solve every task with and without 3am, and scores the results.
// node benchmark/run.mjs --model sonnet --runs 3
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { score, tasks, print } from './score.mjs';

const { values: o } = parseArgs({ options: {
  model: { type: 'string', default: 'sonnet' },
  runs: { type: 'string', default: '3' },
  task: { type: 'string' },
  parallel: { type: 'string', default: '3' },
} });
const runs = Number(o.runs), parallel = Number(o.parallel);
if (![runs, parallel].every((n) => Number.isInteger(n) && n > 0)) throw new Error('--runs and --parallel must be whole numbers above 0');
if (o.task && !tasks.includes(o.task)) throw new Error(`Unknown task. Choose one of: ${tasks.join(', ')}`);

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const skill = readFileSync(here('../skills/3am/SKILL.md'), 'utf8').replace(/^---[\s\S]*?---\s*/, '');
// "careful" is the fair rival: would one plain sentence do the same job as the skill?
const arms = {
  baseline: null,
  careful: 'Write robust, production-ready code and handle errors and edge cases.',
  '3am': skill,
};

// Without these, a run started from inside Claude Code would look like a nested session.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'CLAUDECODE' && k !== 'CLAUDE_CODE_ENTRYPOINT'));

function ask(prompt, system, cwd) {
  const args = ['-p', '--model', o.model, '--output-format', 'json', '--no-session-persistence',
    '--setting-sources', 'project', '--strict-mcp-config', '--disable-slash-commands',
    '--permission-mode', 'acceptEdits', '--allowedTools', 'Read,Write,Edit,Bash(node *)'];
  if (system) {
    const file = join(mkdtempSync(join(tmpdir(), '3am-sys-')), 'system.md');
    writeFileSync(file, system);
    args.push('--append-system-prompt-file', file);
  }
  return new Promise((ok) => {
    let out = '', err = '';
    const child = spawn(process.env.CLAUDE_BIN ?? 'claude', args, { cwd, env });
    const timer = setTimeout(() => child.kill('SIGKILL'), 15 * 60_000);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); ok({ error: e.message }); });
    child.on('close', () => {
      clearTimeout(timer);
      try { const r = JSON.parse(out); ok(r.is_error ? { error: r.result } : r); }
      catch { ok({ error: (err || out || 'no output, or stopped after 15 minutes').slice(0, 300) }); }
    });
    child.stdin.on('error', () => {});
    child.stdin.end(prompt);
  });
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = here(`./results/${stamp}-${o.model.replace(/[^\w.-]/g, '_')}`);
const jobs = [];
for (let run = 1; run <= runs; run++)
  for (const task of o.task ? [o.task] : tasks)
    for (const arm of Object.keys(arms)) jobs.push({ run, task, arm });
console.log(`${jobs.length} sessions of Claude Code with ${o.model}. This uses your own plan or API credit.`);

const results = [];
let failure;
async function worker() {
  for (let job; !failure && (job = jobs.shift());) {
    const cwd = mkdtempSync(join(tmpdir(), '3am-run-'));
    const answer = await ask(readFileSync(here(`./tasks/${job.task}/prompt.md`), 'utf8'), arms[job.arm], cwd);
    // A session that could not run is not a bad solution: stop instead of counting it.
    if (answer.error) { failure = answer.error; return; }
    const file = join(cwd, 'solution.mjs');
    const code = existsSync(file) ? readFileSync(file, 'utf8') : null;
    const s = await score(job.task, file);
    results.push({ ...job, ...s, lines: code ? code.trim().split('\n').length : 0, cost: answer.total_cost_usd ?? null });
    const dir = join(outDir, job.arm, job.task);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `run-${job.run}.mjs`), code ?? '// The agent did not create solution.mjs\n');
    console.log(`\n[${job.arm}, run ${job.run}]`); print(s);
  }
}
await Promise.all(Array.from({ length: parallel }, worker));
if (failure) { console.error(`\nStopped, nothing to publish. Claude Code said: ${failure}`); process.exit(1); }

const sum = (rows, k) => rows.reduce((a, r) => a + (r[k] ?? 0), 0);
const table = Object.keys(arms).map((arm) => {
  const rows = results.filter((r) => r.arm === arm);
  const [s, t] = [sum(rows, 'survived'), sum(rows, 'total')];
  return `| ${arm} | ${s} of ${t} (${Math.round((100 * s) / t)}%) | ${rows.filter((r) => r.works).length} of ${rows.length} | ${Math.round(sum(rows, 'lines') / rows.length)} | $${sum(rows, 'cost').toFixed(2)} |`;
});
const report = [`# ${o.model}, ${runs} run(s) per task`, '', '| Setup | Incidents survived | Basic case works | Lines on average | Cost |', '| --- | --- | --- | --- | --- |', ...table, ''].join('\n');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'report.md'), report);
writeFileSync(join(outDir, 'results.json'), JSON.stringify({ model: o.model, runs, date: new Date().toISOString(), results }, null, 2));
console.log(`\n${report}\nSaved in ${outDir}`);
