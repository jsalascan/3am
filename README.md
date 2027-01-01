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
PAGED   checkout.mjs:6  double click charges the card twice
PAGED   checkout.mjs:7  order update fails after the charge; the retry charges again
PAGED   checkout.mjs:6  gateway charges but the reply is lost; the retry charges again
PAGED   checkout.mjs:7  reply with no chargeId (e.g. a decline) still marks the order paid
PAGED   checkout.mjs:6  gateway never answers; pay() is still waiting after 10 minutes

5 of 5 would have woken you up.
```

- **`PAGED`** means a test made it happen. It is not an opinion about your code.
- **`ASLEEP`** means it tried and your code held.
- **`UNTESTED`** means it could not run that case, and it says why.

Ask it to fix what it found and it runs the same tests again. They stay in your project, so the failure cannot come back unnoticed.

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

Seven tasks and 39 incidents. The prompts never mention what will go wrong. The checks run the code for real: they kill the process in the middle of a save, hang the API and drop replies.

| Write this | What happens to it |
| --- | --- |
| [Checkout](benchmark/tasks/double-charge) | Double click, two servers, lost reply, declined card |
| [Currency converter](benchmark/tasks/hung-api) | The API hangs, stalls, forgets the currency, answers 503 |
| [Database migration](benchmark/tasks/half-migration) | It dies at every possible step, runs twice, meets a customer with no name |
| [Nightly import](benchmark/tasks/silent-import) | Bad order, broken amount, useless logs, leaked token |
| [Settings file](benchmark/tasks/torn-settings) | 20 saves at once, killed while saving, damaged file |

| Review this project | What is already wrong with it |
| --- | --- |
| [Shop](benchmark/tasks/shop-review) | 11 failures: the last unit sold twice, webhooks out of order, a paid order cancelled by the cron |
| [Billing](benchmark/tasks/billing-review) | 10 failures: the cron on two servers, January 31, a customer who cancels while being charged |

**Claude Sonnet does not need this skill to pass.** Writing new code, on January 1, 2027, with 3 runs per task:

| Setup | Incidents survived | Lines on average |
| --- | --- | --- |
| No instructions | 54 of 54 | 59 |
| One sentence asking for production-ready code | 54 of 54 | 78 |
| 3am | 54 of 54 | 68 |

These scores include [a correction to one unfair check](benchmark/results/2027-01-01T12-23-02-252Z-sonnet/NOTE.md). The review tasks have a single run so far, too few for a table, and all three setups found and fixed everything there too. The code is in [`benchmark/results`](benchmark/results).

The benchmark itself is checked on every push: the fragile code survives 1 of 39 incidents, and a solid version survives all 39.

To measure your model, with Claude Code signed in and Node 22.13 or newer:

```bash
npm run bench -- --model sonnet --runs 3
```

It runs 63 sessions on your own plan, and it runs code written by the model on your machine, so use a container if that worries you. Add `--task shop-review` to try just one.

<h3 id="incidents">
<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/section-incidents-light.svg">
  <img src="assets/section-incidents-dark.svg" width="100%" alt="Your worst night">
</picture>
</h3>

Every check here should come from something that woke somebody up. [Send yours](https://github.com/jsalascan/3am/issues/new?template=incident.yml), with no company names, and it can become the next one with your name on it. If you'd rather write it yourself, [here is how](CONTRIBUTING.md).

---

Made by [Jose Salas](https://github.com/jsalascan) in Tenerife. [MIT](LICENSE).
