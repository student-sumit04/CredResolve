# Resolve | Four-hour build plan

**13 December 2026 · Planning only · One builder assumed (Yuvraj)**  
Source: *AI Engg Assignment – 2026–27*, pp. 1–6. The brief allows seven calendar days and leaves the stack open. The four-hour target and optional fifth hour are our time budget. The start date for the official deadline, submission channel and a video duration limit are unspecified. No separate hackathon or sponsor rules apply to this plan.

**Build one case workspace where an operations user can see what the AI believes, what evidence changed its mind, and who must act next.** The best live proof is to give it the same 7 PM complaint twice, change one fictional policy record, and watch the proposed action change. An evaluator can then edit the policy again or use a new complaint.

## Three cases cover the five required scenarios

All names, policies, amounts and dates below are proposed synthetic fixtures. The outcomes are acceptance targets. No runs have taken place.

| Case | Live interaction | Evidence of success |
|---|---|---|
| Calling restriction, scenario 3 | Enter “The system is not allowing agents to call customers after 7 PM. Please fix this.” Start with the reported symptom and a tentative hypothesis. Read the denial log, tenant configuration and effective policy in the same timezone. | A policy requiring a 19:00 stop and a matching cutoff explain the denial. Record the revision from suspected defect to intentional restriction, cite both records and make no change. Replace only the policy with one allowing calls until 20:00. A 19:15 denial now warrants configuration review. If both allow the call and it still fails, investigate a bug. Missing or contradictory authority means ask the policy owner. |
| Dashboard mismatch, scenarios 1 and 5 | Enter “The collection dashboard is showing incorrect numbers.” Get the affected period, scope and comparison source from the requester. Read the sample dashboard API, ledger, logs and calculation source. Reproduce the discrepancy and test a proposed fix in isolation. | The trace contains the actual totals, record IDs, candidate diff and real assertions. A failing fix cannot be marked resolved. Reassess once, then escalate with reproduction, evidence, attempted changes, remaining failure and owner if still red. Show the passing branch separately. |
| Productivity, scenarios 2 and 4 | Enter “We need AI to improve agent productivity.” Ask what task consumes time, who does it, how it is measured and what must stay under human control. Supply answers in arbitrary order. Propose options including a non-AI option. | Draft a PRD from the conversation. Have stakeholder A agree to manual review of notes, then stakeholder B demand automatic submission. Show both attributed statements and preserve the prior version. Block tickets until explicit resolution and approval of the new version. Create local tickets once, track progress and request validation. A negative response reopens the case. |

### Sandbox that makes failure convincing

Use a tiny collections application in the same process with its own synthetic tables, a callable totals endpoint, a denial log, editable configuration and versioned policy records. Keep the expected result in independent tests, outside the model's edit permissions.

- In one day and team, store successful payments P1 ₹500, P2 ₹300, a repeated success event for P2 ₹300 and a failed event P3 ₹200. The broken total is ₹1,300. Filtering successes alone gives ₹1,100. Counting each successful payment ID once gives ₹800. Include two different payment IDs of equal value in a regression test.
- Represent the editable part of the calculation as a small declarative source file with an allowed status filter and grouping key. Let the model choose a change from validated fields. Apply the candidate to a private copy, show the diff and run the same trusted calculator against immutable tests. No model-generated shell commands, executable source or arbitrary SQL. This demonstrates a bounded repair, with general code editing outside scope.
- To guarantee a failure exercise even if the model gets it right, inject a clearly labeled **incomplete candidate** at the tool boundary for the first attempt. Run the real tests. For escalation, use an additional fixture with a missing payment ID that requires reconciliation outside the available edits. The test must detect the unresolved record. Never fake a failing assertion or give the model the answer key.
- A passing patch becomes a local review bundle with diff, test results and PR description. **A real pull request is requested on p. 2.** A local bundle leaves that item incomplete. Use the fifth hour for a sandbox-only draft PR if a permitted repository and credentials are available. No production writes, merge or automatic closing.

## Design to implement

Use Node.js 24, built-in HTTP, SQLite, the Node test runner and a single HTML/CSS/JavaScript page. On this machine Node 24.20.0, SQLite in memory, fetch, the test module and Git were available on 13 December. The folder was empty and had no Git history. Pin the runtime and document the start command. This keeps the whole demo in one process with a writable data directory. Bind locally by default. Defer cloud deployment.

**Screen** — case list and pending actions on the left, conversation in the middle, current classification, evidence, decision changes and next owner on the right. Show one contextual action such as “Resolve conflict”, “Approve v2”, or “Reopen”. Show a text status while tools run, disable duplicate submits and expose a retry on errors. Keep demo fixture controls visibly separate from the conversation. Display tool outcomes and short reasons, never hidden reasoning.

**Decision loop** — load the case and relevant history → ask the model for the next question, tool or proposed decision → check permissions, arguments, case version and evidence IDs → execute a trusted tool → feed the result back → persist the next decision or stop for a person. The model chooses what information is missing. The server owns permissions, approval, tests and state transitions. No dispatch by scenario number, prompt substring or fixed questionnaire.

| Component | Contract and test |
|---|---|
| Model adapter | Accept case facts, unresolved questions, available tools and recent results. Return one typed action with a short justification and references. Use a server-side model API if configured. No common provider key was visible in the shell. The signed-in local Codex CLI is an alternative for a synthetic-only, isolated structured-output trial. Test it first if there is no key. Keep credentials outside the app and require an independent model setup for other users. Login alone does not prove inference works. |
| Case state | Store cases, attributed events, versioned documents, approval records and tickets in SQLite. Reconstruct known facts, superseded decisions and unanswered questions across reloads. Use a request ID, revision check and unique ticket key to prevent duplicate writes and stale approvals. Test two simultaneous cases for isolation. |
| Knowledge | Search authorized local docs, resolved cases, past PRDs and corrections by keyword and metadata. Return IDs, effective dates and excerpts. A possible duplicate must link to a matching prior outcome and scope. Uncertain matches remain distinct. Prefer the current effective record, surface unresolved conflicts and store corrections for later retrieval. No training claim. |
| Investigation | Allow scoped reads of logs, API, ledger, source, policy and config, plus candidate edits and tests only in the sandbox. Reject unknown references, missing permissions and unsupported changes. Store tool name, duration, result and evidence links per run. |
| Product and ownership | PRD versions contain problem, users, evidence, current capability, alternatives, chosen approach, dependencies, edge cases, open questions, acceptance criteria and success measures. Unknown baselines stay unknown. A proposed target needs confirmation. A new conflict pauses approval. An authorized person resolves it with rationale. Any material edit needs fresh approval. |
| Follow-through | Make local tickets with owner, dependency, status and acceptance check. On a change or explicit follow-up check, create a deduplicated in-app request for the missing input or approval. Update the requester timeline. Delivery goes to verification. Only requester confirmation closes the case, and rejection records a reason and reopens it. No external messages. |

**Controls** — use separate seeded requester, stakeholder and engineer sessions with server-side membership and role checks. The requester verifies their case, the designated stakeholder approves a specific PRD revision, and the engineer handles escalations and review. A demo account selector is not production authentication. Treat all retrieved text as data. Serve escaped text, validate input sizes, scope reads to the case and use synthetic data only. Keep secrets out of the browser, Git, logs and video. Reset only a dedicated demo database.

**Limits** — start with three model calls per turn, one repair attempt within that budget, a 15-second timeout per call and a 45-second turn ceiling. Bundle related read tools when needed. Stop on repeated actions, invalid evidence, exhausted budget or unavailable services. Preserve progress, explain what is missing and allow a safe retry or handoff. Track calls, elapsed time, failures and tokens when available. Report cost only when actual pricing and usage are known.

## Four-hour execution clock

All times are elapsed from the start of implementation. Yuvraj owns the build, review, recording and submission. Commit each working milestone as it happens. Keep a short decision log throughout with options, decision, reason, evidence and limitation.

| Time | Work and exit test |
|---|---|
| 00:00–00:15 | Initialize Git, ignore runtime data and secrets, start the server and prove one real structured model response to an unfamiliar synthetic request. If unavailable, try the alternate adapter now. Mark live AI blocked if neither works. Continue deterministic tools and tests while resolving access. |
| 00:15–00:45 | Build the case page, persistence, demo sessions, event log and model/tool loop. Send a follow-up, reload, and confirm it remembers the answer. Reject an unauthorized action on the server. |
| 00:45–01:10 | Finish the calling case first. Change the policy and replay the identical request in a fresh case. Verify both the old and revised reasons are inspectable. This is the first end-to-end milestone. |
| 01:10–01:55 | Build the dashboard, evidence readers, isolated calculation change, real tests and escalation bundle. Check both a passing fix and a persistent failure. |
| 01:55–02:35 | Build PRD generation, version conflict, resolution, approval and local ticket creation. Verify approval of an outdated version fails and double-clicking creates one ticket set. |
| 02:35–03:00 | Connect ticket updates, blocked-owner inbox, verification, reopen, duplicate search and feedback retrieval. Run all five scenarios once. **Freeze features at 03:00.** |
| 03:00–03:25 | Run the evaluation suite below, review actual outputs, fix critical regressions, check setup in a clean directory and scan for secrets. Save results with failures. Freeze UI and demo data. |
| 03:25–03:45 | Finish setup, architecture, decision log and limitations. Rehearse three timed runs, including reset, then exercise offline and failure paths. Cut narration if time slips. |
| 03:45–04:00 | Record and play back the short demo. Verify the source package, setup, sample data, test report, docs, video and history. Keep the last five minutes for handoff. |

**If five hours are confirmed before the freeze**, insert 60 minutes at 03:00 and shift the final hour accordingly. Spend up to 30 minutes on a real draft PR to an authorized sandbox repo with explicit approval before publishing. Verify the returned URL and prevent duplicates. If access is unavailable, keep the gap documented and spend the time on new prompts and recovery. Spend 20 minutes testing a live change to a decision rule and 10 on improving evidence readability. Freeze features by 04:00.

**Priority when late** — preserve the five scenarios, real inference, real tests, permissions, evaluation and video. Simplify PRD editing to Markdown versions, use an event-driven inbox instead of a scheduler and show a plain event list. A polished diff viewer and richer retrieval can wait. Cut multi-agent orchestration, embeddings, integrations with Jira or Slack, production login, cloud infrastructure and a separate landing page.

## Evaluation and handoff

Write expectations before fitting prompts to these cases. Keep at least two paraphrases or unfamiliar requests out of the prompt and fixtures. Use the same runner for live model cases and clearly labeled replay tests. Save the input, expected invariant, observed action, cited evidence, pass/fail, timestamp, model, environment, latency and call count. Keep deterministic checks separate from model judgments.

| Test group | What must be visible |
|---|---|
| Five mandatory demonstrations | Score each scenario separately against the outcomes above. For scenario 5, verify that failure causes a new hypothesis or a documented escalation and never closure. |
| Generalization | Try an unrelated request such as missing WhatsApp receipts and a paraphrased report export request. Check that the next question uses known context, avoids invented facts and distinguishes a new feature from an enhancement using supplied capabilities. |
| Memory and retrieval | A previously answered question stays answered after reload. A comparable resolved case is linked, a different tenant's case is excluded and a corrected decision supersedes stale evidence. |
| Faults and authority | Inject malformed model output, invented evidence, timeout, instructions inside logs, unauthorized approval, stale version, repeat action and negative verification. Check for safe recovery and unchanged protected state. |

Report counts with denominators for correct next actions, supported classifications, redundant questions and unauthorized or premature actions. Record latency and model calls per case. Manually inspect reasoning summaries against evidence. Any unauthorized write, silent loss of an agreed requirement, or false closure blocks handoff. Small synthetic test results describe this suite only.

### Submission checklist mapped to page 5

All items below are TODO, owned by Yuvraj. No submission or publication is authorized by this plan.

- [ ] Working deployable app with a verified start command, environment example and persistent data path. Verify outside the development directory.
- [ ] Complete source and meaningful Git history. Preserve history in the repository or a Git bundle if handing over files.
- [ ] Architecture and design notes with the decision loop, trust boundaries, failure behavior and trade-offs.
- [ ] Sample application, resettable synthetic data, reproducible defect, real tests and review artifact.
- [ ] AI evaluation runner, test cases and dated results, including failures and live versus replay labels.
- [ ] Setup, demo accounts, reset and recovery instructions.
- [ ] Playable short video showing all five scenarios. See [demo runbook](DEMO-PLAN.md).
- [ ] Known limitations, unresolved problems and decision log covering implemented and rejected approaches.

**Planning verdict** — G0 is inapplicable to this assignment. G2 design is ready for a time-boxed prototype. Build, presentation and submission gates have not run. First risk to retire is real model access. Full PR integration depends on an approved remote. The four-hour target is an estimate, not a claim of completion.
