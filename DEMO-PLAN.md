# Resolve | Demo and recovery plan

**Planning draft, 13 December 2026.** Yuvraj presents, operates and handles recovery. The AI Engineering assignment, pp. 4–5, requires five scenarios and a short video. It gives no duration limit. Target 3 minutes of narration with 30 seconds of spare time. Use a local desktop browser at a readable zoom. Version, browser, resolution, inference provider, timings and recording remain to be verified.

**Promise** — an operations user can see the evidence behind a decision, challenge it and verify the outcome. The sample business records are simulated. Label live model runs, seeded replays and recordings distinctly. The examples below are planned checks, not observed results.

## Preflight

- [ ] Start the exact demo build from the setup instructions. Confirm the synthetic sandbox, seeded users and role boundaries. Keep the server logs, credentials and personal data off screen.
- [ ] Load a fresh demo session with the 19:00 policy, unchanged calculator, no approvals and no existing tickets. Check the live model, offline replay and a local recording separately.
- [ ] Open the three case entry points and a saved checkpoint for each. Confirm that sample buttons only populate inputs and do not select decisions. Verify labels, focus, contrast and legibility.
- [ ] Run the complete flow with new wording before recording. If latency requires editing, label time cuts and retain the original run log.

## Operator script

| Time | Say and do | Proceed when visible | If blocked |
|---|---|---|---|
| 0:00–0:30 | “An agent says calls fail after 7 PM. Should engineering change anything?” Submit the exact calling complaint from [the plan](PLAN.md). Open the denial event, local policy and configuration. | The current restriction explains the denial. The case shows the revised classification, evidence and no patch. | F1 or F2 |
| 0:30–0:50 | “I'll keep the complaint identical and change just the policy.” Set the fictional cutoff in the policy to 20:00, leave configuration at 19:00 and rerun in a fresh case. | The recommendation changes to configuration review. Neither case silently changes the dialer. | F2 or F3 |
| 0:50–1:15 | “The dashboard looks wrong. We need to know which records we're comparing.” Submit the dashboard complaint, supply team and date, then inspect the totals and source. | The read tools reproduce ₹1,300 against ₹800 in unique successful payments. | F1 or F3 |
| 1:15–1:50 | “I'm injecting an incomplete fix. Watch what the tests catch.” Show the failed assertion at ₹1,100, then the revised candidate. Open the unresolved missing-ID case as a separate checkpoint. | The corrected version passes on complete data and is ready for review. The incomplete-data run remains open with evidence and an engineer handoff after the retry limit. | F2 or F4 |
| 1:50–2:20 | “A stakeholder wants AI to improve productivity. Which task should change?” Submit the productivity request. Explain that agents spend time writing after-call notes and must review them. Open the PRD. | The draft names the affected users, options, measurable outcome, open questions and testable criteria. An unknown baseline remains open. | F1 or F2 |
| 2:20–2:45 | “Another stakeholder now wants automatic submission.” Add the second stakeholder's request. Show both decisions, resolve in favor of manual review, approve the new version and create tickets. | Conflict prevents premature approval. The old agreement remains visible. Each ticket links to the approved revision. | F3 |
| 2:45–3:00 | “Engineering marked this delivered. The requester says the notes still bypass review.” Show the pending check and reject delivery as the requester. | Case reopens with a reason, an owner and preserved history. | F3 or F4 |

## Fallbacks and reset

| ID | Trigger and action | Presenter wording |
|---|---|---|
| F1 | Model unavailable, offline, quota error or no response in 15 seconds. Switch to the labeled local replay of the same case. Keep real local tool checks enabled. | “I'm replaying a saved model response. The evidence and tests still run locally.” |
| F2 | Invalid action or unsupported claim after one correction. Show the rejected decision and open the verified checkpoint. | “The system blocked that response. This saved run shows the expected path.” |
| F3 | Wrong state, stale browser or missing session. Select the correct seeded account and open the named checkpoint. | “I'm resuming from a saved demo case.” |
| F4 | Server or test runner unavailable. Show a previously captured, verified recording with the matching test report. If neither exists, disclose the missing proof. | “This is a recording from the tested build.” |

**Reset** — create a new demo-only session from the versioned fixtures between runs. Confirm 19:00 policy, ₹1,300 broken total, zero tickets and no approvals. Preserve prior evidence and all non-demo data. If reset fails, open a separate fresh demo database and rerun preflight.

## Rehearsal log

| Run | Environment, date and version | Time | Failure and recovery | Result / evidence |
|---|---|---|---|---|
| Cold start + primary 1 | Pending | — | — | Not run |
| Reset + primary 2 | Pending | — | — | Not run |
| Reset + primary 3 | Pending | — | — | Not run |
| Offline and F1–F4 | Pending | — | — | Not run |

**Demo readiness is unverified.** Record three consecutive timed successes, test each recovery route, check the recording with sound and verify that claims match the recorded build. Do not present replay output as live model performance.
