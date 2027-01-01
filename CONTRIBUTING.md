# Contributing

## Send an incident

Open an issue with the incident form. You don't need to write code. Leave out company names, customer data and anything your employer would not want public.

## Add a benchmark task

Create a folder in `benchmark/tasks` with four files:

| File | What it holds |
| --- | --- |
| `prompt.md` | An ordinary request. Describe the interface and never hint at the failure |
| `check.mjs` | `happy`, plus `incidents`: an object with one check per failure |
| `fragile.mjs` | What a rushed developer would write. It passes `happy` and fails at least one incident |
| `solid.mjs` | The simplest version that survives all of them |

To start from a whole project instead, put it in `project/` with its entry in `src/index.mjs`, add the repaired version in `solid/`, and write the same request in `prompt.md` and `drill.md`, where the second one asks for `/3am`. In `mutants.mjs`, write how to put each failure back into the repaired version. See `shop-review`.

Then run `npm test`. It fails if the task cannot tell the two solutions apart.

A good incident is fair: a careful engineer could see it coming from the prompt alone. Check what the code does, not how it is written.

## Change the skill

The prompt is short on purpose, and every line costs tokens in every session. Show a benchmark result before and after, including anything that got worse. If you edit the rules in `skills/3am/SKILL.md`, copy them to `3am.md` too. `npm test` checks that they match.

## Publish results

Attach the whole folder that `npm run bench` creates, including the generated code. Results with fewer than 3 runs per task are too noisy to publish.
