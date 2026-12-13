# Architecture and decision log

## Data flow

```mermaid
flowchart LR
  O[Operations workspace] --> H[HTTP and session boundary]
  H --> S[(Tenant-scoped SQLite)]
  H --> A[Decision loop]
  A --> M[Live model or local rules]
  M --> A
  A --> V[Action validator]
  V --> T[Evidence tools and isolated tests]
  T --> A
  A --> S
  H --> R[Approval and requester verification]
  R --> S
  R --> G[Opt-in GitHub draft]
```

The case document stores attributed messages, evidence, rule candidates, requirement revisions, approval and ticket state, and auditable events. One optimistic revision guards each mutation. A per-process case lock prevents parallel turns. Request IDs deduplicate repeat turns. Tenant predicates scope both history and interactive reads. The role selector issues an opaque session cookie for a seeded demo identity.

A turn starts with a case snapshot. The provider asks a question, proposes a tool action or makes a structured decision. The server validates the action and the referenced evidence, enforces an attempt budget, and calls a trusted local function. Tool output becomes a numbered evidence record before the next model step. The engine stops after a result, escalation, invalid-output recovery limit or exhausted time budget. Each step records duration, safe details and token counts when the provider returns them. Usage is measured per provider where available. No financial cost estimate is embedded.

The collections tool uses the same calculator as the sandbox HTTP endpoint. The ledger and logs are synthetic. The agent selects two validated rules in memory. The same calculator runs against a separate collection of immutable expected outcomes. The patch is never applied to the live local fixture. A candidate may be reviewed after those assertions pass. An engineer must explicitly confirm a configured GitHub sandbox before a draft is created there.

The model can draft a requirement or propose a revision. The server preserves old revisions, attributes the change and blocks approval while disagreements remain. The designated stakeholder approves one exact version. Tickets capture criteria and dependencies, and their state drives the current owner and follow-up. Delivery opens verification and only the requester can close it.

## Decisions

| Choice | Options considered | Reason and trade-off |
|---|---|---|
| Node HTTP, SQLite, vanilla browser app | Full-stack framework with a separate API and database | One process, no dependency installation and rapid reproduction. Querying across case documents would need a normalized schema at larger scale. |
| Structured actions and trusted tools | Free-form shell execution, a fixed questionnaire, a multi-agent framework | The model can adapt to evidence without writing production resources. New capabilities require a defined tool and validator. |
| Synthetic sample business application | Real collections CRM, database and communications | Immutable examples make the evidence and failure reproducible. Production fidelity stops at the tested rules and records. |
| Scoped keyword retrieval and versioning | Vector store or training on feedback | Exact scope and provenance matter for incidents and policy. Retrieval has limited semantic recall, especially offline. |
| Explicit eligibility and reviewer transitions | Let a model pick approvers or close tickets | Preserves decision ownership and blocks false closure. Demo identities are synthetic, with no identity provider. |
| Optional draft branch | Direct patch to the base branch, local diff only | Supports real human review when configured. The default local workflow stays available with no external setup. |
| Separate offline and live evaluation | Treat scripted responses as model validation | Reproducible workflow checks and separate evidence for live decisions. A small synthetic suite cannot establish general accuracy. |

## Modules for live modification

- `src/reasoner.mjs` supplies provider instructions and the offline fallback.
- `src/agent.mjs` defines tool selection constraints, evidence validation, retries and escalation.
- `src/workflow.mjs` defines PRD and delivery transitions.
- `src/sandbox.mjs` holds fixtures, tests and policy outcomes.
- `src/pull-request.mjs` publishes and reconciles an explicitly authorized draft.
- `scripts/evaluate.mjs` contains runnable scenarios and behavioral rubrics.

## Runtime boundaries

| Boundary | What the implementation checks |
|---|---|
| Browser and API | The local scenario switcher sets a seeded identity. The server checks session, tenant, role and workflow state where relevant. The prototype assumes a trusted local evaluator. |
| Model calls | Each turn allows up to five steps and about 75 seconds across them. The default provider timeout is 35 seconds per Codex decision and 15 seconds per OpenAI API decision, subject to the remaining turn budget. An invalid proposal can get one repair opportunity inside the budget. |
| Investigation | `collect`, `dialer`, `knowledge`, and `candidate` are the registered tools. The server validates arguments and the scope needed for conclusions, then attaches evidence with case-local IDs. Fixture and historical results are checked against the incident before supporting verification or deduplication. |
| Repair | The sandbox uses the same calculator for the sample endpoint and the isolated candidate. It evaluates only two allowed rule fields. A failed attempt can be revised once within a repair cycle. An engineer can open a new investigation after requester rejection. A repeated rejected patch is retained as evidence and escalated. |
| Product workflow | A PRD baseline is derived from a reported measurement with attribution, or recorded as unknown. Contradictory proposals preserve the original wording and enter a conflict state. Approval applies to a specific revision after conflicts are resolved. |
| Delivery and recovery | Ticket state drives the current owner and next action. Requester rejection preserves feedback and reopens the case. HTTP retries with the same request identity and input reuse the saved result. |

## Optional GitHub draft pull request

This integration writes to a dedicated sandbox repository after an engineer confirms the displayed destination. The included tests use a simulated GitHub API. The standard demo uses the downloadable local review report.

1. Seed your sandbox repository with [the unmodified collections rules](../sandbox/collections.rules.json) on the target base branch, at `sandbox/collections.rules.json`.
2. Copy [the environment example](../.env.example) to `.env`. Set `RESOLVE_GITHUB_REPOSITORY`, `RESOLVE_GITHUB_BASE`, and `RESOLVE_GITHUB_TOKEN`. Use a token scoped to that sandbox repository with Contents and Pull requests write permissions.
3. Restart the app, run the passing dashboard scenario, switch to **Ishan Patel**, and select **Create GitHub draft PR**. Confirm the intended repository and base branch.
4. The publisher revalidates the candidate and base rules, writes the rule change on a case-specific branch and opens a draft. The case stores the draft link. Review the draft in GitHub.

See [limitations](LIMITATIONS.md) for the local deployment, notification, knowledge retrieval and integration boundaries.

## Assignment capability map

| Assignment section | Where to inspect the implementation and its evidence |
|---|---|
| 2A–B. Intake and classification | [Model adapter](../src/reasoner.mjs) and [decision loop](../src/agent.mjs). Live scenarios 1–3 exercise clarification and classification, including a reclassification. |
| 2C. Bug investigation and repair | [Sandbox tools](../src/sandbox.mjs) and [scope checks](../src/case-facts.mjs). Scenarios 1 and 5 exercise the passing and failed repair paths. |
| 2D–E. Product requirements, ownership and follow-up | [Workflow transitions](../src/workflow.mjs) and [case store](../src/store.mjs). Scenarios 2 and 4 cover drafting and approval. The requester-verification exercise covers delivery, rejection and reopening. |
| 2F. Knowledge and feedback | [Sandbox records](../src/sandbox.mjs) and [history retrieval](../src/agent.mjs). The existing-capability and historical-incident cases exercise retrieval. Requester feedback remains in the case history. |
| 3. Technical expectations | [Evaluation guide](EVALUATION.md) maps evidence, authority, error handling, timings and provider usage to executable checks. |
