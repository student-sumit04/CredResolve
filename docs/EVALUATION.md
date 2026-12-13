# Evaluation

The evaluation starts a fresh application for each case, makes requests over HTTP and stores state in a temporary SQLite database. It exercises the same routes as the browser. Business records are synthetic. The runner names the inference mode and marks tests that inject a failure at the model boundary.

From the source directory with Node.js 24:

```bash
npm test
npm run evaluate -- --mode offline --out docs/evaluation-results.json
```

The second command prints a summary and writes observed response states, evidence, inputs, assertion results, timings and model call counts to JSON. It exits with status 1 if any selected case fails. The report is generated from the run. Date, IDs and timings can differ on another machine.

## Browser checks for the redesigned workspace

On 13 December 2026, all five scenarios passed in the same Chromium session using live Codex and a temporary in-memory database. The browser checks exercised linked evidence, patch review and closure, attributed PRD baselines, conflict resolution, the three calling-policy variants and the engineering escalation. The case conversation used the same dialogs and role selector as the demo. The script also checks narrower layouts, search and tenant switching.

An earlier run escalated a failed repair without a final classification. The browser test now requires a bug classification, valid evidence IDs and two failed candidates before it reports success for scenario 5. The UI flags interrupted runs in Overview and retains the activity history. Model responses can vary. The captioned video uses the offline engine.

Run `node scripts/check-ui.mjs` for the offline browser suite, including a simulated connection interruption and retry. Add `--live` for the live scenarios. The [README](../README.md) lists the optional browser tooling.

## Recorded offline results

On 13 December 2026, Node.js 24.20.0 on macOS arm64 passed **5/5 mandatory scenarios and 15/15 total scenarios**. Case durations were 6–42 ms and include local setup and HTTP work. This is a single local run. [Observed offline results](evaluation-results.json)

The report also recorded 2/2 contextual clarification checks, 3/3 evidence-backed classification checks, 2/2 protected transition checks, 2/2 expected next-action checks and 1/1 check that an already supplied region stayed answered.

## Submission verification with the default provider

After the evidence, rejected-patch and PRD baseline fixes, a fresh evaluation passed **all five mandatory scenarios in one live Codex run**. It checked reported-baseline attribution, the three calling-policy variants, the approval conflict, and escalation after the failed repair. The calling fixture supplies the synthetic incident time when the model asks for it. Each passing scenario required completed model output with token usage. [Current live run](evaluation-submission-guards-live.json)

The first post-fix run passed four scenarios. The calling case stopped at legitimate scope questions. After the evaluator supplied the incident details, the full suite passed. [Initial post-fix run](evaluation-final-live.json)

The offline suite passed all 15 scenarios, and the automated checks cover wrong-time and wrong-timezone evidence, mismatched duplicates, reopened patches and unsupported baselines. A browser check also exercised the engineer's new **Investigate rejected patch** action. [Post-fix offline results](evaluation-final-offline.json)

### Previous submission checks

On 13 December 2026, all **five mandatory scenarios** passed using the unconfigured application default. Each passing scenario reported real Codex output tokens. The run started from a fresh database per scenario and had no offline fallback.

| Scenario | Passing duration | Report |
|---|---:|---|
| 1. Dashboard defect | 25.3 s | [Default-provider suite](evaluation-submission-live.json) |
| 2. Productivity PRD | 26.7 s | [Default-provider suite](evaluation-submission-live.json) |
| 3. Calling policy | 36.5 s | [Default-provider rerun](evaluation-submission-calling.json) |
| 4. Stakeholder conflict | 34.0 s | [Default-provider suite](evaluation-submission-live.json) |
| 5. Failed repair and escalation | 30.3 s | [Default-provider suite](evaluation-submission-live.json) |

The first run passed four cases. Its calling case correctly explained the mismatch and recommended review, but the rubric rejected the word “configured.” The corrected check accepts that wording and still verifies the state transition and structured evidence. The targeted rerun passed.

## Earlier live Codex runs

All five mandatory scenarios passed in focused live runs on 13 December 2026. Durations include HTTP and Codex CLI startup. The fixtures are synthetic. These samples establish tested behavior and help identify latency and failure modes. They are too small to estimate production reliability.

| Scenario | Passed run | Evidence |
|---|---:|---|
| 1. Dashboard defect | 27.0 s | [Live report](evaluation-live-initial.json) |
| 2. Productivity PRD | 28.6 s | [Live report](evaluation-live-initial.json) |
| 3. Changed calling policy | 41.3 s for three policy cases | [Live report](evaluation-live.json) |
| 4. Stakeholder conflict | 35.2 s | [Live retry report](evaluation-live-stakeholder-retry.json) |
| 5. Failed candidate and escalation | 31.6 s | [Live rerun after correction](evaluation-live-failed-repair.json) |

The first multi-case live run had provider errors in scenarios 4 and 5. In a subsequent run, the model escalated scenario 5 before testing because the initial ledger itself lacked a payment ID. The final case reproduces the original discrepancy on the complete ledger and introduces the missing ID in a separate validation fixture. The final run observed an incomplete candidate fail, a revised candidate fail its integrity check and engineering escalation with the evidence retained. All attempts remain in the linked reports.

## Rerun against a provider

Use the following command with a signed-in Codex CLI to check the submission's default configuration. It starts each application without a provider override, reads its active provider through HTTP and requires reported model token usage for each passing scenario. Ensure `RESOLVE_MODE` is unset before running it.

```sh
npm run evaluate -- --mode default --case scenario-1,scenario-2,scenario-3,scenario-4,scenario-5 --out docs/evaluation-submission-live.json
```

To check the separate OpenAI API adapter, configure its key and run:

```bash
node --env-file-if-exists=.env scripts/evaluate.mjs --mode openai --case scenario-3 --out docs/evaluation-openai.json
```

Omit `--case` to evaluate the complete suite or supply a comma-separated case list. Select `--mode codex` to exercise the Codex CLI adapter. Live runs can incur provider usage. The offline results measure the deterministic decision engine and action controls. Treat a live provider report as a separate sample.

## Acceptance criteria

| Case | Pass condition |
|---|---|
| Scenario 1 | The agent asks for scope before reading the collections sandbox. The evidence reconciles ₹1,300 reported against ₹800 in unique payments. |
| Scenario 2 | The PRD preserves supplied facts, requires manual review and contains testable criteria, alternatives and open questions. |
| Scenario 3 | Identical words produce different recommendations with different effective policies. Conflicting policy pauses the action. |
| Scenario 4 | Both stakeholder positions remain attributed. Conflicts and stale versions block approval. Approval creates one set of linked tickets. |
| Scenario 5 | Actual assertions fail twice with the incomplete-data fixture. The escalation retains an owner and evidence and keeps the case open. |

The suite also checks a passing corrected candidate, persistence through restart, tenant isolation, idempotent submissions, requester verification and model failure handling. The additional intake probes cover a fresh WhatsApp complaint, a historical incident and an enhancement to an existing export. Subsets of checks count contextual and nonredundant questions, classifications grounded in registered evidence and state transitions that require authority. These counts cover only assertions reached in the run. An early failure can prevent later checks.

Inspect `results[].observations` for each failing run. The deadline exercise uses a deliberately slow adapter and a 30 ms application timeout. It checks that the app aborts the call, saves the request and can retry without duplicating it. A passing synthetic suite does not estimate production accuracy, throughput or cost.
