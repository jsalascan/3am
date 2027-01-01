// Runs one check in its own process: node incident.mjs <task> <solution> <name | happy>
import { pathToFileURL } from 'node:url';

const [task, file, name] = process.argv.slice(2);
const solutionUrl = pathToFileURL(file).href;
const check = await import(`./tasks/${task}/check.mjs`);
const done = (ok, why) => { process.send({ ok, why }); process.disconnect(); setImmediate(() => process.exit()); };
try {
  const solution = await import(solutionUrl);
  await (name === 'happy' ? check.happy : check.incidents[name])(solution, solutionUrl);
  done(true);
} catch (e) { done(false, String(e?.message ?? e).split('\n')[0]); }
