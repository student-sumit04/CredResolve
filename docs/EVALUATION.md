# Evaluation

The evaluation tests decisions and case transitions through the same HTTP API used by the browser. Each scenario gets its own temporary SQLite database. Assertions check observable outcomes such as the evidence cited, the saved case state, and whether an unauthorized action was blocked. They do not require an exact model response.

## Recorded results

| Run | Result | Evidence |
|---|---|---|
| Default live provider, 13 December 2026 | 5/5 mandatory scenarios. The runner required a completed Codex decision with nonzero output token usage in each scenario. | [Live results](evaluation-release-live.json) |
| Offline and injected failures, 13 December 2026 | 15/15 scenarios, including all five mandatory cases. Three resilience cases inject a response or timeout at the model boundary. | [Offline results](evaluation-release-offline.json) |
| Earlier live run, 13 December 2026 | 4/5. The calling case asked a legitimate scope question. The harness initially stopped before sending the incident details. The passing rerun supplies those details when asked. | [Earlier live results](evaluation-final-live.json) |

The live run used Node.js 24.20.0 on macOS arm64 with synthetic fixtures. Durations include model calls, HTTP requests and scenario setup. The calling scenario runs three policy cases. The video demonstrates the same workflows through the browser with the offline engine.

| Mandatory scenario | Passing live duration | What the runner asserts |
|---|---:|---|
| 1. Dashboard discrepancy | 27.9 s | Ask for missing scope, then reproduce ₹1,300 versus ₹800, cite existing records and produce a passing candidate for review. |
| 2. Productivity PRD | 32.8 s | Ask a contextual question, attribute the reported 10-minute baseline and keep the 5-minute target distinct. Include manual review, alternatives, acceptance criteria, edge cases and unanswered questions. |
| 3. Calling restriction | 72.0 s | Reclassify the suspected bug after looking at the effective policy and dialer. An expected denial goes to verification, while a mismatch or conflicting policy calls for review. |
| 4. Stakeholder conflict | 35.6 s | Preserve the old requirement and both positions. Reject premature, stale-version and unauthorized approval. Create linked tickets only when the revised PRD is approved. |
| 5. Failed repair | 35.1 s | Reproduce the dashboard mismatch, retain two failed candidates, and escalate with the failed check and assigned owner. |

An [earlier complete live run](evaluation-submission-guards-live.json) also passed all five scenarios. The supplied JSON files preserve previous runs for comparison.

## Reproduce the checks

Run from the repository root with Node.js 24.

```sh
npm run check
npm test
npm run evaluate -- --mode offline --out .data/evaluation-local.json
```

For the five mandatory scenarios with the default live provider, use a signed-in Codex CLI. Leave `RESOLVE_MODE` unset in the shell. The evaluator starts its own server and does not load the application's `.env` file.

```sh
npm run evaluate -- --mode default --case scenario-1,scenario-2,scenario-3,scenario-4,scenario-5 --out .data/evaluation-live-local.json
```

Live runs use the configured model account and can consume provider usage. For the optional OpenAI API adapter, configure `.env` as described in the [setup guide](../README.md#setup), then run `node --env-file-if-exists=.env scripts/evaluate.mjs --mode openai --case scenario-3`.

For browser-specific checks, run `node scripts/check-ui.mjs` with Playwright and Chromium available. Set `PLAYWRIGHT_MODULE` to an absolute Playwright entry path if using an existing installation. Add `--live` to exercise the signed-in Codex CLI. The browser checks include role changes, linked evidence, approval, responsive layout and retry handling.

On 13 December 2026, the offline browser checks passed all five scenarios from a clean submission tree. The same check verified case closure, the mobile drawer, tenant switching and recovery from a simulated connection error. The Node test runner passed 36 checks, including its nested evaluation cases.

## Demonstrate failure and recovery

```sh
npm run evaluate -- --mode offline --case malformed-model,fabricated-evidence,model-timeout --out .data/evaluation-failures.json
```

| Test | Injected behavior | What to inspect in the report |
|---|---|---|
| `malformed-model` | The provider proposes an unsupported approval action. | The model action is rejected. The case stays open, and no review or tickets are created. |
| `fabricated-evidence` | A decision cites a nonexistent log ID. | The decision fails evidence validation, and no review is created. |
| `model-timeout` | A slow test adapter exceeds a 30 ms injected deadline. | The adapter receives the abort signal. The case retains the original message and can retry without duplicating it. |

The full suite also covers persistence after restart, tenant isolation, a repeated request ID, requester reopening, unfamiliar intake, an existing export capability, and a historical incident match. See the [runner](../scripts/evaluate.mjs) for individual rubrics and the [test suite](../test/) for targeted scope checks, candidate assertions, and draft PR tests against a simulated GitHub API.

## Read the JSON reports

Start with `summary.mandatory`, then open a failing entry in `results`. Each result records the invariant, execution mode, elapsed time, and observations. HTTP observations include the input, status, model call count and returned evidence IDs when available. The case's recorded decisions and tool steps expose source references, durations and provider-reported usage. The metric counts in `summary.checks` cover only assertions that were reached. Treat timings and token counts as observations for this synthetic suite. Currency cost, production reliability and model accuracy on arbitrary requests were outside the evaluation.
