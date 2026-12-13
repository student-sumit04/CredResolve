# CredResolve

CredResolve helps operations teams turn vague requests into decisions backed by evidence. It asks for missing context, investigates a synthetic business sandbox, tests a bounded repair or drafts product requirements, and routes the result through human review and requester verification.

[Watch the 2:42 narrated demo](docs/credresolve-demo.mp4) · [Run the five scenarios](DEMO-PLAN.md) · [Inspect the evaluation results](docs/EVALUATION.md)

## Setup

Use Node.js 24 with npm and a browser. The project was verified with Node.js 24.20.0. The application has no npm dependencies to install.

Run the app from the directory that contains `package.json`:

```sh
npm start
```

Open [http://127.0.0.1:3400](http://127.0.0.1:3400). By default, **Live model** uses a signed-in Codex CLI on your PATH. Run `codex login status` to check authentication or `codex login` to sign in. The header indicates the configured mode. A successful case turn confirms that the provider responds.

| Mode | Setup |
|---|---|
| Default live model | Sign in to the Codex CLI and run `npm start`. Set `CODEX_MODEL` to override the CLI model selection if needed. |
| OpenAI API | Copy `.env.example` to `.env`. Set `RESOLVE_MODE=openai` and `OPENAI_API_KEY` in that file, then run `npm start`. Optionally set `OPENAI_MODEL`. |
| Offline rehearsal | Run `RESOLVE_MODE=offline RESOLVE_DB=:memory: npm start` in a POSIX shell. The header shows **Local reasoning**, and all five scenarios work without model credentials. |

Live modes send case context to the selected provider. Use synthetic data. The server binds to loopback for evaluation on a trusted machine. The role switcher provides seeded demo identities. For Windows PowerShell, set the offline environment variables with `$env:RESOLVE_MODE = 'offline'` and `$env:RESOLVE_DB = ':memory:'` before running `npm start`.

By default SQLite saves cases to `.data/credresolve.sqlite`. Set `RESOLVE_DB` to a writable path to keep a separate persistent workspace, or use `:memory:` for a fresh workspace at each start. Set `PORT` to choose another loopback port. Stop the server with Ctrl+C.

## Demo

On the home screen, choose a case under **Demo scenarios**. **Overview** shows the decision and next action, **Evidence** opens the supporting records, and **Activity** shows the audit trail. Choose **New case** to reset the current sandbox settings. Existing cases stay in the inbox.

| Assignment scenario | What to show |
|---|---|
| 1. Ambiguous bug | Ask for scope, reconcile ₹1,300 against ₹800, then review the passing patch and verify it as the requester. |
| 2. Ambiguous requirement | Turn a productivity request into a PRD with an attributed 10-minute baseline, a 5-minute target, manual review and acceptance criteria. |
| 3. Incorrect initial classification | Compare a policy-aligned denial with a configuration mismatch using the same complaint and different sandbox policy. |
| 4. Conflicting information | Show both positions, keep the prior agreement visible, resolve the conflict and approve the new version to create linked tickets. |
| 5. Failed autonomous resolution | Show two failed repair attempts and the handoff to engineering with failed assertions and an open case. |

The [demo runbook](DEMO-PLAN.md) gives exact inputs, role changes, video timestamps and recovery steps. The recording uses synthetic data and offline inference. Live model evidence is available in the [evaluation results](docs/EVALUATION.md).

## Architecture

A Node.js server hosts the browser UI, SQLite workflow, model adapter and sandbox. The model proposes a structured action. The server checks the case scope, evidence and permissions before executing it. The model can request a tool or propose an outcome. The designated people approve requirements, accept patches and close their cases. See the [architecture diagram, workflow and decision log](docs/ARCHITECTURE.md).

The required bug investigation runs entirely in the local sandbox. The passing review includes an apply-ready diff and test results. An optional GitHub adapter can publish a draft after engineering confirms a configured sandbox destination. See [draft pull request setup](docs/ARCHITECTURE.md#optional-github-draft-pull-request) and [known limitations](docs/LIMITATIONS.md).

## Verify and evaluate

```sh
npm run check
npm test
npm run evaluate -- --mode offline --out .data/evaluation-local.json
```

The [evaluation guide](docs/EVALUATION.md) explains how to run the live suite, read the reports, and reproduce a malformed model action, fabricated citation, or timeout. The optional [browser checker](scripts/check-ui.mjs) uses Playwright with Chromium. The application and HTTP tests run without it.

## Submission contents

| Deliverable in the assignment, page 5 | Location |
|---|---|
| Working, deployable application | [Server entry point](src/server.mjs) and [browser UI](public/) for local deployment |
| Complete source and meaningful Git history | This repository's source tree and commit history |
| Architecture, design and decision log | [Architecture and decisions](docs/ARCHITECTURE.md) |
| Sample application or sandbox | [Sandbox implementation](src/sandbox.mjs), [calculation rules](sandbox/collections.rules.json), and the two dashboard paths in the [runbook](DEMO-PLAN.md) |
| AI evaluation framework, tests and results | [Evaluation guide](docs/EVALUATION.md), [runner](scripts/evaluate.mjs), and [tests](test/) |
| Setup instructions | [Setup](#setup) and the [configuration example](.env.example) |
| Short demonstration video | [Narrated MP4](docs/credresolve-demo.mp4) |
| Known limitations and unresolved problems | [Known limitations](docs/LIMITATIONS.md) |

Clone the repository from its GitHub page, then follow [Setup](#setup) from the repository root. Use `git log --oneline` to inspect the implementation history.

## Screenshot

![Resolve workspace showing the request form and five demo scenarios](docs/workspace.png)
