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
