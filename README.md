# CredResolve

CredResolve is a local AI product and engineering workspace for operations requests. It gathers missing context, investigates authorized synthetic data, and routes the outcome through engineering review or stakeholder approval. The case stays open until the requester verifies the outcome.

## Run it

Requires Node.js 24.20.0, a browser, network access and a signed-in Codex CLI available on your PATH. Check the CLI with `codex login status`. If needed, run `codex login`. The application itself has no package installation step.

```sh
npm start
```

Open [localhost:3400](http://127.0.0.1:3400) and check that the header says **Live model**. Select a scenario in **Demo scenarios** and submit it. The switcher provides five synthetic accounts. Asha files and verifies cases, Mira approves PRDs, Dev supplies a second stakeholder perspective, and Ishan reviews candidates and updates tickets. **Other workspace** demonstrates tenant isolation. Running a fresh case resets the demo context without clearing history.

The default **Live model** runs the Codex CLI for each decision. You can set `CODEX_MODEL` to select a model available to your account. To use the OpenAI API instead, copy `.env.example` to `.env` and set `RESOLVE_MODE=openai` and `OPENAI_API_KEY`. Model errors keep the case open for retry.

```sh
# Optional offline rehearsal
RESOLVE_MODE=offline npm start
```

Live modes send case context to the configured model. Use synthetic content only. SQLite persists case state in `.data/credresolve.sqlite`. Set `RESOLVE_DB=:memory:` for an isolated ephemeral session or set `RESOLVE_DB` to a writable mounted path for a persistent installation. `PORT` changes the loopback port. Run behind a trusted local access boundary, as the seeded role switch is intentionally available to anyone at that endpoint. For a classroom evaluation on another computer, run the same command on that machine.

## Demonstrations

| Scenario | Steps and expected result |
|---|---|
| 1. Ambiguous dashboard defect | Pick **Dashboard numbers**. Reply with North, 2026-12-12 and the payments ledger. Inspect the ₹1,300 dashboard result against the ₹800 ledger total, then open the passing candidate and tests. |
| 2. Ambiguous productivity request | Pick **Agent productivity**. Explain that operations agents spend 10 minutes on after-call notes, the target is 5 minutes, and manual review is required. Inspect the PRD and its open questions. |
| 3. Incorrect initial classification | Pick **7 PM calling restriction**. Run the complaint with policy and config at 19:00. If asked for scope, report that the denial occurred on 2026-12-12 at 19:15 Asia/Kolkata. Start a fresh case and change policy alone to 20:00. Compare the proposed next action and evidence. Missing or conflicting policy calls for a human review. |
| 4. Conflicting stakeholders | Open the product case from scenario 2. Switch to Dev, request automatic submission without manual review, and inspect the pending change. Switch to Mira, resolve the conflict, and approve the new revision to create tickets. |
| 5. Failed autonomous resolution | Pick **Failed autonomous fix**. Provide the same team, date and ledger context as scenario 1. Reproduce the discrepancy, then inspect the injected incomplete candidate and the missing payment identity in a separate validation fixture. Real failed assertions trigger engineering escalation. |

For closure, deliver both approved tickets as Ishan in dependency order. Switch to Asha and confirm or reject the result. Rejection restores an engineering task with the requester’s reason. For a passing collections patch, Ishan can select **Accept tested patch**. If Asha reopens it, Ishan can select **Investigate rejected patch**. The previous patch and rejection remain visible in **Previous patch reviews**. Repeating the same patch cannot send it for verification again.

Evidence must match the case before it can support resolution. The sandbox checks the reported team and date for collection records and historical duplicates, and checks the time of a dialer denial against its log. A PRD baseline quotes the reported current measurement and identifies its source. If no supported baseline is available, the draft labels it unknown.

[Watch the captioned browser walkthrough recorded in offline rehearsal mode](docs/credresolve-demo.mp4)

### Draft pull request

The default review bundle includes an apply-ready diff, test outcomes and a description. For a real draft PR, first seed an authorized GitHub sandbox repository with this project's `sandbox/collections.rules.json` on the base branch. Configure the optional settings in `.env.example` with a token scoped to that repository, with Contents and Pull requests write permissions. Restart, generate a passing candidate, switch to Ishan and confirm the displayed target. The application rechecks the candidate, verifies the base rules, commits only those rules to a case-specific branch and opens a draft. It can reconcile the same branch if a response is lost. Review it in GitHub before merging. The supplied evaluation validates the publisher with a simulated GitHub API. Remote publication requires separate credentials and confirmation.

## Verify and evaluate

```sh
npm run check
npm test
npm run evaluate -- --mode offline --out docs/evaluation-results.json
# Confirm all five mandatory scenarios use the application's default provider:
npm run evaluate -- --mode default --case scenario-1,scenario-2,scenario-3,scenario-4,scenario-5
```

The evaluator drives the HTTP endpoints and records inputs, relevant results, pass/fail rubrics, elapsed times and provider mode. The sandbox tests use independent expected values and execute against the candidate rules. For the live discussion, edit a policy fixture, explain the changed finding, then modify the guard in `src/agent.mjs` and run the corresponding tests. Use the [evaluation notes](docs/EVALUATION.md), [architecture and decision log](docs/ARCHITECTURE.md) and [known limitations](docs/LIMITATIONS.md) for the expected behavior and trade-offs.

The submission archive includes the source tree and a Git bundle. To inspect the implementation history after extracting the ZIP, run `git clone CredResolve-history.bundle CredResolve-with-history` from the directory containing the bundle.
