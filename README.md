<img src="assets/banner.svg" width="100%" alt="3am. Your AI isn’t on call. You are.">

[The drill](#drill) · [Install](#install) · [Benchmark](#benchmark) · [Send your incident](https://github.com/jsalascan/3am/issues/new?template=incident.yml)

**Type `/3am` and your agent breaks your code before production does.** It clicks Pay twice, hangs the API, kills the process halfway and sends the webhook again. Then it shows you which ones would have woken you up, with a test for each.

<img src="assets/demo.svg" width="100%" alt="A customer clicks Pay twice on a 42 euro order. Before /3am they pay 84 euros. After /3am they pay 42.">

The difference is one line. Both sides are written by hand to show the failure: clone the repo and run `npm run demo` to see it happen.

```diff
  const { chargeId } = await gateway.charge({
    orderId, amount: order.amount, currency: 'EUR',
+   idempotencyKey: `order-${orderId}`,
  });
```

<h3 id="drill">
<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/section-drill-light.svg">
  <img src="assets/section-drill-dark.svg" width="100%" alt="The drill">
</picture>
</h3>

Type `/3am` before you merge. The agent goes through your diff looking for the places where it pays, saves, sends or waits. For each failure that could really happen there, it writes a small test that causes it, and runs it.

This is what it said about [a fragile checkout](benchmark/tasks/double-charge/fragile.mjs), with Claude Sonnet:

```text
PAGED   checkout.mjs:5  double click charges the card twice
PAGED   checkout.mjs:6  crash after the charge but before the save: the retry charges again
PAGED   checkout.mjs:6  gateway never answers, so pay() hangs forever
PAGED   checkout.mjs:6  reply without a chargeId still marks the order paid
```

- **`PAGED`** means a test made it happen. It is not an opinion about your code.
- **`ASLEEP`** means it tried and your code held.
- **`UNTESTED`** means it could not run that case, and it says why.

Ask it to fix what it found and it runs the same tests again. They stay in your project, to warn you if the failure comes back.

<h3 id="install">
<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/section-install-light.svg">
  <img src="assets/section-install-dark.svg" width="100%" alt="Install">
</picture>
</h3>

**Claude Code**

```text
/plugin marketplace add jsalascan/3am
/plugin install 3am@3am
```

**Codex, Cursor, Copilot, Gemini CLI and other agents that read skills**

```bash
npx skills add jsalascan/3am
```

No dependencies, no account, nothing running in the background. It is [one Markdown file](skills/3am/SKILL.md).

**Anything else:** paste [`3am.md`](3am.md) into your `AGENTS.md` or rules file. You get the rules without the command. This is also the way to have them on all the time.

<h3 id="questions">
<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/section-questions-light.svg">
  <img src="assets/section-questions-dark.svg" width="100%" alt="Eight questions">
</picture>
</h3>

The drill starts from these, and the agent also asks them while it writes. Most code needs none. It only handles the ones that apply.

| The question | The night it saves you |
| --- | --- |
| What if it runs twice? | The customer pays 84 for a 42 order |
| What if it never answers? | One slow API takes your whole checkout down |
| What if it answers garbage? | Your page sells everything for `NaN` |
| What if it dies halfway? | The deploy fails, and so does every retry |
| What if the reply got lost? | You charge again because of a timeout |
| What if one item is bad? | Row 3 breaks, and 4,997 orders never arrive |
| What will I read at 3am? | `Something went wrong`, with the API token next to it |
| How do I undo it? | You can't |

It also knows when to stop: no circuit breaker for a pure function, no new dependency you didn't ask for, no swallowed errors. The full prompt is [one short file](skills/3am/SKILL.md).

<h3 id="benchmark">
<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/section-benchmark-light.svg">
  <img src="assets/section-benchmark-dark.svg" width="100%" alt="Benchmark">
</picture>
</h3>

Your agent can already fix these failures. What it rarely leaves behind is a test that notices when one comes back.

We gave Claude Sonnet 5.6 three small projects with 29 failures in them, and asked it to review and fix each one before a deploy. Then we put the failures back one at a time and ran the tests it had left.

| Setup | Failures fixed | Caught by its tests when they come back | Cost |
| --- | --- | --- | --- |
| No instructions | 84 of 87 | 18 of 87 (21%) | $2.43 |
| Asked for robust code and a test for every fix | 84 of 87 | 48 of 87 (55%) | $4.01 |
| **3am** | 84 of 87 | **63 of 87 (72%)** | $3.23 |

<sub>January 1, 2027. 3 runs per project, 27 sessions.</sub>

With Claude Haiku 5.5, a smaller model:

| Setup | Failures fixed | Caught by its tests when they come back | Cost |
| --- | --- | --- | --- |
| No instructions | 72 of 87 | 32 of 87 (37%) | $0.22 |
| Asked for robust code and a test for every fix | 81 of 87 | 49 of 87 (56%) | $0.31 |
| **3am** | 80 of 87 | **62 of 87 (71%)** | $0.54 |

**Where it does not help**

- **It does not make Sonnet fix more.** All three setups fixed the same failures. With Haiku, one plain sentence did as well as 3am.
- **It does not make new code safer with Sonnet.** In [five tasks that start from nothing](benchmark/results/2027-01-01T12-23-02-252Z-sonnet), an earlier version of 3am, one sentence and no instructions at all survived 54 of 54 incidents.
- **It misses things.** No Sonnet session, with or without 3am, saw that [a slow download can finish last](benchmark/tasks/prices-review) and overwrite new prices with old ones.
- **It is a small benchmark, written by the author of the skill.** One of the three projects was written after the skill was finished, to check that it was not tuned to the other two. There 3am also led: 15 of 24 against 11 with Sonnet, and 21 against 19 with Haiku.

The projects are [a shop](benchmark/tasks/shop-review), [a billing service](benchmark/tasks/billing-review) and [a supplier's price list](benchmark/tasks/prices-review). Every session is in [`benchmark/results`](benchmark/results), with its code and its report. On every push, CI checks that the broken versions fail and the repaired ones hold.

To measure your model, with Claude Code signed in and Node 22.13 or newer:

```bash
npm run bench -- --model sonnet --runs 3 --task shop-review,billing-review,prices-review
```

That is 27 sessions on your own plan, and it runs code written by the model on your machine, so use a container if that worries you. Leave out `--task` to run all eight tasks.

<h3 id="incidents">
<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/section-incidents-light.svg">
  <img src="assets/section-incidents-dark.svg" width="100%" alt="Your worst night">
</picture>
</h3>

Every check here should come from something that woke somebody up. [Send yours](https://github.com/jsalascan/3am/issues/new?template=incident.yml), with no company names, and it can become the next one with your name on it. If you'd rather write it yourself, [here is how](CONTRIBUTING.md).

---

Made by [Jose Salas](https://github.com/jsalascan) in Tenerife. [MIT](LICENSE).
