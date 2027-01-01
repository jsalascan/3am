<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/banner-light.svg">
  <img src="assets/banner-dark.svg" width="100%" alt="3am. Your AI isn’t on call. You are. A skill that makes your agent write code as if it had to answer the phone.">
</picture>

<p>
  <a href="#install"><img src="assets/button-install.svg" height="40" alt="Install"></a>
  <a href="#benchmark"><img src="assets/button-benchmark.svg" height="40" alt="Benchmark"></a>
  <a href="https://github.com/jsalascan/3am/issues/new?template=incident.yml"><img src="assets/button-incident.svg" height="40" alt="Send your incident"></a>
</p>

**Your agent gets the happy path right. Then a customer double-clicks, an API hangs, a deploy dies halfway, and your phone rings.** 3am makes the agent think about those nights while it writes, and adds a command that causes them on purpose before you merge.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/demo-light.svg">
  <img src="assets/demo-dark.svg" width="100%" alt="Click, click. Without 3am the same order is charged twice, 42 plus 42 euros. With 3am it is charged once.">
</picture>

The difference is one line. Both versions are written by hand to show the failure: clone the repo and run `npm run demo` to see it happen.

```diff
  const { chargeId } = await gateway.charge({
    orderId, amount: order.amount, currency: 'EUR',
+   idempotencyKey: `order-${orderId}`,
  });
```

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

**Anything else:** paste [`3am.md`](3am.md) into your `AGENTS.md` or rules file. You get the rules without the command. This is also the way to have them on all the time.

<h3 id="questions">
<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/section-questions-light.svg">
  <img src="assets/section-questions-dark.svg" width="100%" alt="Eight questions">
</picture>
</h3>

Most code needs none of these. The agent only handles the ones that apply.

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

<h3 id="drill">
<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/section-drill-light.svg">
  <img src="assets/section-drill-dark.svg" width="100%" alt="The drill">
</picture>
</h3>

Type `/3am` before you merge. The agent looks for what could go wrong in your diff, writes a small test that causes it, and runs it. It only reports what it ran, and you keep the tests.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/drill-light.svg">
  <img src="assets/drill-dark.svg" width="100%" alt="Running the drill on a fragile checkout: three failures would have paged you, one would not.">
</picture>

<h3 id="benchmark">
<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/section-benchmark-light.svg">
  <img src="assets/section-benchmark-dark.svg" width="100%" alt="Benchmark">
</picture>
</h3>

Five everyday tasks and 18 incidents. The prompts never mention what will go wrong. The checks run the code for real: they kill the process in the middle of a save, hang the API and drop replies.

| Task | What happens to it |
| --- | --- |
| [Checkout](benchmark/tasks/double-charge) | Double click, two servers, lost reply, declined card |
| [Currency converter](benchmark/tasks/hung-api) | The API hangs, stalls, forgets the currency, answers 503 |
| [Database migration](benchmark/tasks/half-migration) | It dies at every possible step, runs twice, meets a customer with no name |
| [Nightly import](benchmark/tasks/silent-import) | Bad order, broken amount, useless logs, leaked token |
| [Settings file](benchmark/tasks/torn-settings) | 20 saves at once, killed while saving, damaged file |

**No AI results are published yet.** What is verified so far is the benchmark itself: a fragile solution written by hand survives 1 of 18, and a solid one survives 18 of 18. CI checks that on every push.

To measure your model, with Claude Code signed in and Node 22.13 or newer:

```bash
npm run bench -- --model sonnet --runs 3
```

It compares three setups: no instructions, one sentence asking for production-ready code, and 3am. If that sentence does just as well, you don't need this skill, and the table will say so. It runs 45 sessions on your own plan, and it runs code written by the model on your machine, so use a container if that worries you.

<h3 id="incidents">
<picture>
  <source media="(prefers-color-scheme: light)" srcset="assets/section-incidents-light.svg">
  <img src="assets/section-incidents-dark.svg" width="100%" alt="Your worst night">
</picture>
</h3>

Every check here should come from something that woke somebody up. [Send yours](https://github.com/jsalascan/3am/issues/new?template=incident.yml), with no company names, and it can become the next one with your name on it. If you'd rather write it yourself, [here is how](CONTRIBUTING.md).

---

Made by [Jose Salas](https://github.com/jsalascan) in Tenerife. [MIT](LICENSE).
