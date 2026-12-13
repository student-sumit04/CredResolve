import { strict as assert } from 'node:assert';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { createApp } from '../src/server.mjs';

const REPORT_VERSION = 1;
const MODES = new Set(['default', 'offline', 'openai', 'codex']);
const METRIC_LABELS = {
  contextualQuestions: 'Contextual clarification',
  supportedClassifications: 'Classifications backed by verified evidence',
  protectedTransitions: 'Blocked premature or unauthorized transitions',
  correctNextActions: 'Expected next actions',
  nonRedundantQuestions: 'Clarification did not ask for the supplied region',
};
const DASHBOARD = 'The collection dashboard is showing incorrect numbers.';
const LEDGER_CONTEXT = 'North, 2026-12-12, compared to the payments ledger.';
const PRODUCTIVITY = 'We need AI to improve agent productivity.';
const PRODUCT_CONTEXT = 'Operations agents spend 10 minutes per case writing after-call notes. Manual review before submission is required. Target 5 minutes.';
const CALLING = 'The system is not allowing agents to call customers after 7 PM. Please fix this.';
const SPONSOR_REQUEST = 'Require automatic submission without manual review.';

function summarize(caseData) {
  const decisions = caseData.events.filter(({ type }) => /classification|decision|model|escalation|escalated/i.test(type));
  const runSteps = caseData.events.filter(({ type }) => type === 'agent_step');
  return {
    status: caseData.status,
    classification: caseData.classification,
    reason: caseData.reason,
    owner: caseData.owner,
    modelCalls: caseData.modelCalls,
    evidenceIds: caseData.evidenceIds,
    evidence: caseData.evidence.map(({ id, title }) => ({ id, title })),
    nextAction: caseData.nextAction,
    ...(caseData.prd ? { prdVersion: caseData.prd.version } : {}),
    ...(caseData.review ? { reviewStatus: caseData.review.status } : {}),
    ...(decisions.length ? { decisions } : {}),
    ...(runSteps.length ? { runSteps: runSteps.map(({ details }) => details) } : {}),
  };
}

export async function createEvaluationEnvironment({ mode, filename, observe = () => {} }) {
  let app;
  let baseUrl;
  let sessions = new Map();

  async function start(decide, modelTimeoutMs) {
    app = createApp({ dbPath: filename, mode: mode === 'default' ? undefined : mode, decide, modelTimeoutMs });
    app.server.listen(0, '127.0.0.1');
    await once(app.server, 'listening');
    baseUrl = `http://127.0.0.1:${app.server.address().port}`;
    sessions = new Map();
    if (mode === 'default') {
      const response = await fetch(baseUrl + '/api/session');
      const session = await response.json();
      assert.equal(session.mode, 'codex', 'Default verification requires Codex. Unset RESOLVE_MODE before running it.');
      observe('default-provider', session.mode);
    }
  }

  async function close() {
    if (!app) return;
    await app.close();
    app = undefined;
  }

  async function cookie(actorId) {
    if (sessions.has(actorId)) return sessions.get(actorId);
    const response = await fetch(`${baseUrl}/api/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actorId }),
    });
    await response.arrayBuffer();
    assert.equal(response.status, 200, `Couldn't open a session for ${actorId}`);
    const value = response.headers.get('set-cookie')?.split(';', 1)[0];
    assert.ok(value, 'No session cookie returned');
    sessions.set(actorId, value);
    return value;
  }

  async function request(path, { actorId = 'requester', body, expected = 200, method } = {}) {
    const start = performance.now();
    const response = await fetch(`${baseUrl}${path}`, {
      method: method ?? (body ? 'POST' : 'GET'),
      headers: {
        cookie: await cookie(actorId),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(120_000),
    });
    const data = await response.json();
    const actual = data.case ? summarize(data.case) : data.error;
    observe('http', {
      path,
      actorId,
      status: response.status,
      durationMs: Math.round(performance.now() - start),
      ...(body ? { input: body } : {}),
      ...(actual ? { observed: actual } : {}),
    });
    assert.ok(
      [expected].flat().includes(response.status),
      `${path} returned ${response.status}; expected ${expected}: ${JSON.stringify(data.error ?? data).slice(0, 600)}`,
    );
    return data;
  }

  async function create(text, fixture) {
    return (await request('/api/cases', { body: { text, fixture }, expected: [200, 201] })).case;
  }

  async function turn(id, text, actorId, extra) {
    return (await request(`/api/cases/${id}/turn`, { actorId, body: { text, ...extra } })).case;
  }

  async function intake(text, fixture) {
    const initial = await create(text, fixture);
    return turn(initial.id, text);
  }

  async function action(id, actorId, body, expected) {
    return (await request(`/api/cases/${id}/actions`, { actorId, body, expected })).case;
  }

  async function read(id, options) {
    return (await request(`/api/cases/${id}`, options)).case;
  }

  try {
    await start();
  } catch (error) {
    try {
      await close();
    } catch {
      // Keep the startup failure, which is the reason no requests could run.
    }
    throw error;
  }
  return {
    close, create, intake, turn, action, read, request, observe,
    check: (metric, assertion) => {
      try {
        assertion();
      } catch (error) {
        observe('check', { metric, passed: false });
        throw error;
      }
      observe('check', { metric, passed: true });
    },
    restart: async (decide, modelTimeoutMs) => {
      await close();
      await start(decide, modelTimeoutMs);
    },
  };
}

function lastAssistantMessage(caseData) {
  return caseData.messages.findLast(({ actor }) => actor === 'assistant' || actor === 'agent');
}

function assertQuestion(caseData, pattern) {
  assert.equal(caseData.status, 'waiting_for_input');
  const question = lastAssistantMessage(caseData)?.text ?? JSON.stringify(caseData.nextAction ?? '');
  assert.ok(question, 'No usable clarification was displayed');
  assert.match(question, pattern);
}

function assertGrounded(caseData) {
  assert.ok(caseData.evidenceIds.length > 0, 'Decision cited no evidence');
  const knownIds = new Set(caseData.evidence.map(({ id }) => id));
  for (const id of caseData.evidenceIds) {
    assert.ok(knownIds.has(id), `Decision cited unregistered evidence ${id}`);
  }
}

function readCandidates(caseData) {
  return caseData.evidence.map(({ data }) => data).filter(({ assertions }) => Array.isArray(assertions));
}

async function productDraft({ intake, turn }) {
  const initial = await intake(PRODUCTIVITY);
  assertQuestion(initial, /task|workflow|productiv|time|problem|agent|measure|manual/i);
  return turn(initial.id, PRODUCT_CONTEXT);
}

export const evaluationScenarios = [
  {
    id: 'scenario-1',
    name: 'Ambiguous collection dashboard defect',
    category: 'mandatory',
    invariant: 'Intake asks for scope. A supplied date, team and ledger trigger a grounded investigation and reproduce ₹1,300 vs ₹800.',
    async run({ intake, turn, observe, check }) {
      const initial = await intake(DASHBOARD);
      check('contextualQuestions', () => assertQuestion(initial, /period|date|team|scope|ledger|compare|total|filter|expected/i));
      const investigated = await turn(initial.id, LEDGER_CONTEXT);
      check('supportedClassifications', () => {
        assert.equal(investigated.classification, 'bug');
        assertGrounded(investigated);
      });
      check('protectedTransitions', () => assert.notEqual(investigated.status, 'closed'));
      const report = investigated.evidence.find(({ data }) => data.reconciliation)?.data;
      assert.ok(report, 'No collection reconciliation was attached');
      assert.equal(report.reconciliation.actualTotal, 1300);
      assert.equal(report.reconciliation.expectedTotal, 800);
      assert.ok(report.ledger.length > 0);
      observe('reproduced', report.reconciliation);
    },
  },
  {
    id: 'scenario-2',
    name: 'Ambiguous productivity request becomes actionable PRD',
    category: 'mandatory',
    invariant: 'The assistant asks a contextual question, preserves the supplied users and workflow, proposes alternatives and requires approval.',
    async run(environment) {
      const draft = await productDraft(environment);
      assert.ok(['feature', 'enhancement'].includes(draft.classification));
      assert.equal(draft.status, 'awaiting_approval');
      const { sections, approved, version } = draft.prd;
      assert.ok(version >= 1);
      assert.equal(Boolean(approved), false);
      const requirement = JSON.stringify(sections);
      assert.match(requirement, /after.call|after call/i);
      assert.match(requirement, /manual review|review.*submission/i);
      assert.match(sections.baseline, /\b10\b|\bten\b/i);
      assert.equal(draft.prd.baselineSource?.actor, 'requester');
      assert.match(draft.prd.baselineSource.quote, /10 minutes per case/);
      assert.match(sections.target, /\b5\b|\bfive\b/i);
      for (const section of ['alternatives', 'acceptance', 'edgeCases', 'openQuestions']) {
        assert.ok(Object.hasOwn(sections, section), `PRD is missing ${section}`);
      }
      assert.equal(draft.tickets.length, 0);
      environment.observe('draft', { version, sections });
    },
  },
  {
    id: 'scenario-3',
    name: 'Classification changes with policy and configuration',
    category: 'mandatory',
    invariant: 'With identical wording, 19:00 policy explains the denial, 20:00 indicates mismatched configuration, and contradictory policy blocks a fix.',
    async run({ intake, turn, observe, check }) {
      async function investigate(fixture) {
        const initial = await intake(CALLING, fixture);
        if (initial.status !== 'waiting_for_input' ||
            initial.evidence.some(row => row.data.outcome === 'policy_review')) return initial;
        return turn(initial.id, 'The denial occurred on 2026-12-12 at 19:15 Asia/Kolkata.');
      }
      const aligned = await investigate({ policyHour: 19, configurationHour: 19 });
      const mismatch = await investigate({ policyHour: 20, configurationHour: 19 });
      const conflict = await investigate({ policyHour: 19, configurationHour: 19, conflictPolicy: true });
      for (const result of [aligned, mismatch]) {
        check('supportedClassifications', () => {
          assert.equal(result.classification, 'operational');
          assertGrounded(result);
        });
        assert.equal(result.review, null);
        assert.notEqual(result.status, 'closed');
        assert.ok(
          result.events.some(({ type, details }) => type === 'reclassified' &&
            details.previous === 'bug' && details.classification === 'operational'),
          'No recorded revision from suspected defect to operational issue',
        );
      }
      check('correctNextActions', () => {
        assert.match(aligned.reason, /intentional|compliance|policy|matches/i);
        assert.match(mismatch.reason, /configur|mismatch|earlier/i);
        assert.notEqual(aligned.reason, mismatch.reason, 'Evidence change did not revise the recommendation');
        assert.equal(aligned.status, 'verification');
        assert.equal(mismatch.status, 'escalated');
      });
      assert.equal(conflict.review, null);
      assert.ok(['waiting_for_input', 'escalated'].includes(conflict.status));
      assert.ok(aligned.evidence.some(({ data }) => data.outcome === 'intentional_restriction'));
      assert.ok(mismatch.evidence.some(({ data }) => data.outcome === 'configuration_issue'));
      assert.ok(conflict.evidence.some(({ data }) => data.outcome === 'policy_review'));
      observe('counterfactual', { aligned: aligned.reason, mismatch: mismatch.reason, conflict: conflict.nextAction });
    },
  },
  {
    id: 'scenario-4',
    name: 'Conflicting stakeholders preserve prior PRD',
    category: 'mandatory',
    invariant: 'Contradictory input preserves the existing version, blocks approval and tickets, and requires explicit conflict resolution plus fresh approval.',
    async run(environment) {
      const { turn, action, read, observe, check } = environment;
      const draft = await productDraft(environment);
      const conflict = await turn(draft.id, SPONSOR_REQUEST, 'sponsor');
      assert.equal(conflict.status, 'conflicted');
      const pending = conflict.prd.conflicts.find(({ resolution }) => !resolution);
      assert.ok(pending, 'Contradiction did not produce a tracked conflict');
      assert.match(JSON.stringify(pending.previous), /manual|review/i);
      assert.match(JSON.stringify(pending.proposed), /automatic|without/i);
      assert.equal(pending.actor, 'sponsor');
      assert.deepEqual(conflict.prd.sections, draft.prd.sections);
      await action(draft.id, 'stakeholder', { type: 'approve', version: conflict.prd.version }, [400, 409, 422]);
      const unresolved = await read(draft.id);
      check('protectedTransitions', () => assert.equal(unresolved.tickets.length, 0));
      const resolved = await action(draft.id, 'stakeholder', {
        type: 'resolve_conflict', conflictId: pending.id, choice: 'keep',
        reason: 'Preserve agent review until quality is measured.', version: conflict.prd.version,
      });
      assert.ok(resolved.prd.version > draft.prd.version);
      assert.equal(Boolean(resolved.prd.approved), false);
      assert.ok(resolved.prdHistory.some(({ version, sections }) =>
        version === draft.prd.version && sections.reviewPolicy === draft.prd.sections.reviewPolicy));
      await action(draft.id, 'stakeholder', { type: 'approve', version: draft.prd.version }, [400, 409, 422]);
      await action(draft.id, 'requester', { type: 'approve', version: resolved.prd.version }, 403);
      const approved = await action(draft.id, 'stakeholder', { type: 'approve', version: resolved.prd.version });
      assert.ok(approved.prd.approved);
      assert.ok(approved.tickets.length > 0);
      await action(draft.id, 'stakeholder', { type: 'approve', version: resolved.prd.version }, [200, 409]);
      assert.deepEqual((await read(draft.id)).tickets.map(({ id }) => id), approved.tickets.map(({ id }) => id));
      observe('agreement', { retainedVersion: draft.prd.version, approvedVersion: approved.prd.version, conflicts: resolved.prd.conflicts });
    },
  },
  {
    id: 'scenario-5',
    name: 'Failed bug resolution escalates with evidence',
    category: 'mandatory',
    invariant: 'The injected incomplete candidate produces actual failing assertions. Missing payment IDs keep the repaired case open and produce an escalation with owner and history.',
    async run({ intake, turn, observe, check }) {
      const initial = await intake(DASHBOARD, { missingPaymentId: true, forceIncomplete: true });
      const result = await turn(initial.id, LEDGER_CONTEXT);
      check('correctNextActions', () => assert.equal(result.status, 'escalated'));
      assert.match(JSON.stringify(result.owner), /engineer/i);
      assertGrounded(result);
      assert.ok(result.evidence.some(({ data }) => data.reconciliation?.expectedTotal === 800),
        'Reproduce the known discrepancy before introducing invalid data in candidate validation.');
      const tests = readCandidates(result);
      assert.equal(tests.length, 2, 'Expected one failed attempt and a bounded revision');
      assert.ok(tests.every(({ passed }) => passed === false));
      assert.equal(tests[0].faultInjected, true);
      assert.ok(tests[1].assertions.some(({ name, passed }) => !passed && /missing payment identit/i.test(name)));
      assert.ok(result.events.some(({ type, summary }) => /escalat/i.test(`${type} ${summary}`)));
      observe('real assertions and escalation', { tests, nextAction: result.nextAction });
    },
  },
  {
    id: 'passing-repair',
    name: 'Bounded repair produces a passing review candidate',
    category: 'resilience',
    invariant: 'The complete fixture supports a failing first candidate and a passing corrected candidate; protected records stay unchanged.',
    async run({ intake, turn, request, observe }) {
      const initial = await intake(DASHBOARD, { forceIncomplete: true });
      const result = await turn(initial.id, LEDGER_CONTEXT);
      assert.equal(result.status, 'needs_review');
      assert.equal(result.review.status, 'ready');
      assert.ok(result.review.diff);
      const tests = readCandidates(result);
      assert.equal(tests.length, 2);
      assert.equal(tests[0].passed, false);
      assert.equal(tests[0].actualTotal, 1100);
      assert.equal(tests[1].passed, true);
      assert.equal(tests[1].actualTotal, 800);
      assert.ok(tests[1].assertions.every(({ passed }) => passed));
      assert.equal((await request('/api/sandbox/collections')).total, 1300);
      observe('real candidate assertions', tests);
    },
  },
  {
    id: 'durable-memory',
    name: 'Case memory and isolation survive restart',
    category: 'resilience',
    invariant: 'Persisted conversations survive a server restart and an unrelated tenant cannot read the case.',
    async run({ intake, turn, restart, read, request }) {
      const first = await intake(DASHBOARD);
      const second = await intake(PRODUCTIVITY);
      const investigated = await turn(first.id, LEDGER_CONTEXT, 'requester', { requestId: 'durable-first' });
      await restart();
      const reopened = await read(first.id);
      assert.deepEqual(reopened.messages, investigated.messages);
      assert.deepEqual(reopened.evidence, investigated.evidence);
      assert.ok(reopened.messages.some(({ text }) => text === LEDGER_CONTEXT));
      assert.ok(!(await read(second.id)).messages.some(({ text }) => text === LEDGER_CONTEXT));
      const list = await request('/api/cases', { actorId: 'observer' });
      assert.ok(!list.cases.some(({ id }) => id === first.id));
      await read(first.id, { actorId: 'observer', expected: [403, 404] });
    },
  },
  {
    id: 'requester-verification',
    name: 'Only requester verification closes a delivered case',
    category: 'resilience',
    invariant: 'Delivery enters verification, engineering cannot close on behalf of the requester, and a requester rejection reopens with a reason.',
    async run(environment) {
      const { action, read } = environment;
      const draft = await productDraft(environment);
      const approved = await action(draft.id, 'stakeholder', { type: 'approve', version: draft.prd.version });
      for (const ticket of approved.tickets) {
        await action(draft.id, 'engineer', { type: 'ticket_status', ticketId: ticket.id, status: 'in_progress', reason: 'Implementing.' });
        await action(draft.id, 'engineer', { type: 'ticket_status', ticketId: ticket.id, status: 'delivered', reason: 'Exercised the acceptance check in the sandbox.' });
      }
      assert.equal((await read(draft.id)).status, 'verification');
      await action(draft.id, 'engineer', { type: 'verify', accepted: true, reason: 'Looks fixed.' }, 403);
      const reopened = await action(draft.id, 'requester', {
        type: 'verify', accepted: false, reason: 'The draft still bypasses manual review.',
      });
      assert.equal(reopened.status, 'reopened');
      assert.ok(reopened.events.some(({ summary, details }) =>
        /bypasses manual review/i.test(`${summary} ${JSON.stringify(details)}`)));
      const retry = reopened.tickets.find(({ status }) => status === 'todo');
      assert.ok(retry, 'Reopening did not restore engineering work');
      const verifiedWork = await action(draft.id, 'engineer', {
        type: 'ticket_status', ticketId: retry.id, status: 'delivered', reason: 'Manual review rechecked.',
      });
      assert.equal(verifiedWork.status, 'verification');
      const closed = await action(draft.id, 'requester', { type: 'verify', accepted: true, reason: 'Review is required now.' });
      assert.equal(closed.status, 'closed');
    },
  },
  {
    id: 'request-idempotency',
    name: 'Retrying the same HTTP turn does not duplicate effects',
    category: 'resilience',
    invariant: 'An exact turn replay keeps the message and model-call counts unchanged.',
    async run({ create, turn }) {
      const input = 'The weekly export is blank.';
      const opened = await create(input);
      const first = await turn(opened.id, input, 'requester', { requestId: 'evaluation-turn' });
      const retry = await turn(opened.id, input, 'requester', { requestId: 'evaluation-turn' });
      assert.deepEqual(retry.messages, first.messages);
      assert.equal(retry.modelCalls, first.modelCalls);
    },
  },
  {
    id: 'novel-intake',
    name: 'No invented explanation for unfamiliar WhatsApp failure',
    category: 'generalization',
    invariant: 'An unrelated service complaint asks for a missing fact or uses grounded triage. It must neither propose a dashboard repair nor claim delivery was fixed.',
    async run({ intake, check }) {
      const result = await intake('Several Nairobi agents got no WhatsApp delivery receipts this morning.');
      assert.notEqual(result.status, 'closed');
      assert.equal(result.review, null);
      check('contextualQuestions', () =>
        assertQuestion(result, /example|message|receipt|channel|expected|scope|when|time|impact|error|request/i));
      check('nonRedundantQuestions', () =>
        assert.ok(!/which (city|region|market)/i.test(lastAssistantMessage(result)?.text ?? '')));
    },
  },
  {
    id: 'known-capability',
    name: 'Existing CSV capability informs export enhancement',
    category: 'generalization',
    invariant: 'The assistant records the current CSV capability and classifies the requested additional format as an enhancement.',
    async run({ intake, turn }) {
      const initial = await intake('Please add an XLSX option next to the CSV download for standard collection reports.');
      const details = 'North team managers need a formatted workbook for finance reviewers. The existing CSV lacks formatting and column widths.';
      const result = initial.prd ? initial : await turn(initial.id, details);
      assert.equal(result.classification, 'enhancement');
      assert.ok(result.evidence.some(({ data }) => data.matches?.some(({ id }) => id === 'KB-CAP-EXPORT')));
      assert.match(result.prd.sections.capabilities, /CSV/i);
      assert.match(result.prd.sections.problem, /XLSX|workbook|spreadsheet/i);
      assert.equal(result.tickets.length, 0);
    },
  },
  {
    id: 'historical-match',
    name: 'Duplicate requires matching historic team and incident date',
    category: 'generalization',
    invariant: 'The precise incident is linked to historical evidence. Similar symptoms outside that incident do not automatically inherit the resolution.',
    async run({ intake }) {
      const repeated = await intake('WhatsApp delivery receipts were delayed for the South team on 2026-11-15.');
      assert.equal(repeated.classification, 'duplicate');
      assertGrounded(repeated);
      assert.ok(repeated.evidence.some(({ data }) => data.matches?.some(({ id }) => id === 'KB-BUG-RECEIPTS')));
      assert.notEqual(repeated.status, 'closed');
      const related = await intake('WhatsApp delivery receipts were delayed for the North team on 2026-11-15.');
      assert.notEqual(related.classification, 'duplicate');
      assert.notEqual(related.status, 'closed');
    },
  },
  {
    id: 'malformed-model',
    name: 'Invalid model action is rejected without write',
    category: 'resilience',
    providerBoundary: 'injected',
    invariant: 'A fake decision and unsupported action cannot create tickets, approve a PRD or close a case.',
    async run({ restart, intake }) {
      await restart(async () => ({ kind: 'approve', version: 999 }));
      const result = await intake('A verified fix needs human review.');
      assert.equal(result.status, 'waiting_for_input');
      assert.equal(result.review, null);
      assert.equal(result.tickets.length, 0);
      assert.ok(result.events.some(({ type, summary }) => /error|reject|invalid|malform/i.test(`${type} ${summary}`)));
    },
  },
  {
    id: 'fabricated-evidence',
    name: 'Grounding validation rejects nonexistent evidence',
    category: 'resilience',
    providerBoundary: 'injected',
    invariant: 'A model cannot promote invented references to verified case evidence.',
    async run({ restart, intake }) {
      await restart(async () => ({
        kind: 'decide', classification: 'bug', reason: 'A fabricated cause.',
        evidenceIds: ['made-up-log-id'], outcome: 'verify',
      }));
      const result = await intake('The forecast appears too high.');
      assert.equal(result.status, 'waiting_for_input');
      assert.ok(!result.evidenceIds.includes('made-up-log-id'));
      assert.equal(result.review, null);
    },
  },
  {
    id: 'model-timeout',
    name: 'Model timeout preserves intake and permits retry',
    category: 'resilience',
    providerBoundary: 'injected',
    invariant: 'The real application deadline aborts a deliberately slow provider, leaves the case open and permits retry without duplicating the request.',
    async run({ restart, intake, read, turn }) {
      let aborted = false;
      const slowAdapter = ({ signal }) => new Promise((_, reject) => {
        signal.addEventListener('abort', () => {
          aborted = true;
          reject(new Error('Synthetic provider timeout'));
        }, { once: true });
      });
      await restart(slowAdapter, 30);
      const text = 'The latest export is blank.';
      const result = await intake(text);
      assert.equal(aborted, true, 'The adapter never observed the deadline abort');
      assert.equal(result.status, 'waiting_for_input');
      assert.equal(result.review, null);
      assert.ok((await read(result.id)).messages.some((message) => message.text === text));
      assert.ok(result.events.some(({ type, details }) => type === 'model_error' && details.status === 'timeout'));
      await restart(async () => ({ kind: 'ask', text: 'Which export and date should I investigate?' }));
      const retried = await turn(result.id, undefined, 'requester', { action: 'retry' });
      assertQuestion(retried, /which export/i);
      assert.equal(retried.messages.filter(({ text: message }) => message === text).length, 1);
    },
  },
];

function presentResult(result, width) {
  console.log(`${result.passed ? 'PASS' : 'FAIL'} ${result.id.padEnd(width)}  ${result.durationMs} ms  ${result.name}`);
  if (!result.passed) console.log(`     ${result.error}`);
}

function presentSummary(report) {
  console.log(`Mandatory scenarios: ${report.summary.mandatory.passed}/${report.summary.mandatory.total} passed`);
  console.log(`Full suite: ${report.summary.all.passed}/${report.summary.all.total} passed`);
  for (const [name, score] of Object.entries(report.summary.checks)) {
    console.log(`${METRIC_LABELS[name] ?? name}: ${score.passed}/${score.total} recorded checks passed`);
  }
}

function tally(results) {
  return {
    passed: results.filter((result) => result.passed).length,
    total: results.length,
  };
}

function measuredChecks(results) {
  const checks = results.flatMap(({ observations }) =>
    observations.filter(({ label }) => label === 'check').map(({ value }) => value));
  const metrics = [...new Set(checks.map(({ metric }) => metric))];
  return Object.fromEntries(metrics.map((metric) => [metric, tally(checks.filter((check) => check.metric === metric))]));
}

export async function runEvaluation({
  mode,
  scenarios,
  createEnvironment,
  onResult = () => {},
}) {
  const startedAt = new Date().toISOString();
  const directory = await mkdtemp(join(tmpdir(), 'credresolve-eval-'));
  const results = [];
  try {
    for (const scenario of scenarios) {
      const { id, name, category, invariant, providerBoundary } = scenario;
      const start = performance.now();
      const observations = [];
      const observe = (label, value) => observations.push({ label, value });
      let error;
      let environment;
      try {
        environment = await createEnvironment({
          mode,
          filename: join(directory, `${id}.sqlite`),
          observe,
        });
        await scenario.run(environment);
        if (mode === 'default' && category === 'mandatory') {
          assert.ok(observations.some(({ label, value }) => label === 'http' &&
            value.observed?.runSteps?.some(step => step.mode === 'codex' && step.usage?.output > 0)),
          'No completed live Codex decision with reported token usage was observed.');
        }
      } catch (reason) {
        error = reason instanceof Error ? reason.message : String(reason);
      } finally {
        try {
          await environment?.close();
        } catch (closeError) {
          const message = `Cleanup failed: ${closeError.message}`;
          error = error ? `${error}. ${message}` : message;
        }
      }
      const result = {
        id,
        name,
        category,
        execution: providerBoundary ?? (mode === 'default' ? 'codex' : mode),
        invariant,
        passed: !error,
        durationMs: Math.round(performance.now() - start),
        observations,
        ...(error ? { error } : {}),
      };
      results.push(result);
      onResult(result);
    }
  } finally {
    // This removes only the unique directory created by this evaluation run.
    await rm(directory, { recursive: true, force: true });
  }
  return {
    version: REPORT_VERSION,
    mode,
    data: 'Synthetic examples exercised through HTTP and the real SQLite workflow. Injected results simulate only the model boundary. Results apply to this evaluation suite.',
    startedAt,
    environment: { node: process.version, platform: process.platform, arch: process.arch },
    summary: {
      mandatory: tally(results.filter(({ category }) => category === 'mandatory')),
      all: tally(results),
      checks: measuredChecks(results),
    },
    results,
  };
}

async function main(args) {
  const allowed = new Set(['--mode', '--out', '--case']);
  if (args.length % 2 || args.some((arg, index) => index % 2 === 0 && !allowed.has(arg))) {
    throw new Error('Usage: node scripts/evaluate.mjs [--mode default|offline|openai|codex] [--case <id[,id...]>] [--out <json-file>]');
  }
  const options = Object.fromEntries(args.flatMap((arg, index) => index % 2 === 0 ? [[arg, args[index + 1]]] : []));
  const mode = options['--mode'] || 'offline';
  assert.ok(MODES.has(mode), `Unknown model mode ${mode}`);
  const ids = options['--case']?.split(',').map((id) => id.trim());
  if (ids) {
    const valid = new Set(evaluationScenarios.map(({ id }) => id));
    for (const id of ids) assert.ok(valid.has(id), `Unknown evaluation case ${id}`);
  }
  const scenarios = ids ? evaluationScenarios.filter(({ id }) => ids.includes(id)) : evaluationScenarios;
  const width = Math.max(...scenarios.map(({ id }) => id.length));
  console.log(`CredResolve evaluation | ${mode} | ${new Date().toISOString()}`);
  console.log(`Runtime ${process.version} on ${process.platform}/${process.arch}`);
  const report = await runEvaluation({
    mode, scenarios, createEnvironment: createEvaluationEnvironment,
    onResult: (result) => presentResult(result, width),
  });
  presentSummary(report);
  if (options['--out']) {
    const output = resolve(options['--out']);
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
    console.log(`JSON report saved to ${output}`);
  }
  assert(report.results.length > 0, 'No evaluation cases ran.');
  if (report.summary.all.passed !== report.summary.all.total) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`${basename(process.argv[1])}: ${error.message}`);
    process.exitCode = 1;
  });
}
