import { performance } from 'node:perf_hooks';
import { boundedText, event, requireCondition as check } from './store.mjs';
import { classify, draft, proposeChange, setStatus } from './workflow.mjs';
import { sandboxTool } from './sandbox.mjs';

const MAX_STEPS = 5;
const outcomes = ['investigate', 'verify', 'escalate', 'duplicate'];
const toolFields = { collect: ['team', 'date'], dialer: [], candidate: ['statusFilter', 'groupBy'], knowledge: ['query'] };

function assistant(item, text) {
  item.messages.push({ actor: 'agent', text, at: new Date().toISOString() });
}

function handoff(item, wording) {
  setStatus(item, 'escalated', 'engineer', wording);
  event(item, 'agent', 'escalated', wording, {
    evidenceIds: item.evidence.map(row => row.id),
    failedChecks: item.review?.tests?.filter(test => !test.passed) ?? []
  });
}

function registeredIds(item, ids) {
  check(Array.isArray(ids) && ids.length > 0 && ids.length <= 12 &&
    ids.every(id => item.evidence.some(row => row.id === id)), 400, 'Use registered evidence IDs.');
  return [...new Set(ids)];
}

function finishDecision(item, action) {
  const ids = registeredIds(item, action.evidenceIds);
  const reason = boundedText(action.reason, 1200);
  check(outcomes.includes(action.outcome), 400, 'Invalid decision outcome.');
  const connected = item.evidence.filter(row => ids.includes(row.id));
  const collection = connected.find(row => row.tool === 'collect' && row.data.reconciliation?.discrepancy);
  const attempt = item.evidence.findLast(row => row.tool === 'candidate');
  if (action.classification === 'bug' && action.outcome === 'escalate' && collection) {
    check(attempt && !attempt.data.faultInjected, 400,
      'Run an isolated candidate on the reproduced discrepancy. If the applied candidate was incomplete, validate one revised candidate.');
  }
  const dialing = connected.find(row => row.tool === 'dialer');
  if (dialing) {
    const expectedClass = dialing.data.outcome === 'suspected_bug' ? 'bug' : 'operational';
    const expectedOutcome = dialing.data.outcome === 'intentional_restriction' ? 'verify' : 'escalate';
    check(action.classification === expectedClass && action.outcome === expectedOutcome, 400,
      'Decision conflicts with the verified calling evidence.');
  }
  if (action.outcome === 'verify') {
    check(dialing?.data.outcome === 'intentional_restriction', 400, 'This case has no verified outcome.');
  }
  if (action.outcome === 'duplicate' || action.classification === 'duplicate') {
    const prior = connected.flatMap(row => row.tool === 'knowledge' ? row.data.matches : []);
    check(action.outcome === 'duplicate' && action.classification === 'duplicate' &&
      prior.some(row => row.duplicateConfirmed), 400, 'Duplicate scope or incident is unconfirmed.');
  }
  classify(item, action.classification, reason, ids);
  if (item.review?.status === 'ready' && action.classification === 'bug') {
    setStatus(item, 'needs_review', 'engineer', 'Review the candidate diff and passing tests.');
  } else if (action.outcome === 'escalate' || item.review?.status === 'failed') {
    handoff(item, dialing?.data.outcome === 'policy_review' ? 'Ask the policy owner to reconcile the calling policy before any change.' :
      'Engineering must review the evidence and the remaining failure or configuration discrepancy.');
  } else if (action.outcome === 'verify' || action.outcome === 'duplicate') {
    setStatus(item, 'verification', item.requesterId, 'Confirm whether the explanation addresses your original request.');
  } else {
    setStatus(item, 'waiting_for_input', item.requesterId, 'Provide additional evidence or ask engineering to investigate.');
  }
  assistant(item, reason + '\n\n' + item.nextAction);
}

function addHistoricalMatches(data, history, item) {
  const conversation = [item.intake, ...item.messages.filter(row => row.actor !== 'agent').map(row => row.text)]
    .join(' ').toLowerCase();
  for (const match of data.matches) {
    if (match.id === 'KB-BUG-RECEIPTS') {
      match.duplicateConfirmed = /south\b/.test(conversation) && /2026-11-15/.test(conversation) &&
        /whatsapp|delivery receipts?/.test(conversation);
    }
  }
  const stopWords = new Set(['the', 'and', 'when', 'what', 'please', 'this', 'that', 'with', 'from', 'have', 'does', 'which']);
  const words = text => new Set((text.toLowerCase().match(/[a-z0-9-]{4,}/g) ?? []).filter(word => !stopWords.has(word)));
  const query = words(data.query);
  for (const prior of history) {
    if (prior.id === item.id || (prior.status !== 'closed' && !prior.prd?.approved)) continue;
    const subject = words(prior.intake);
    if ([...query].filter(word => subject.has(word)).length < 2) continue;
    data.matches.push({
      id: prior.id, type: prior.status === 'closed' ? 'resolved_case' : 'approved_prd',
      title: prior.title, effectiveOn: prior.updatedAt,
      excerpt: (prior.prd?.sections.reviewPolicy || prior.reason || prior.nextAction).slice(0, 350),
      source: 'Authorized workspace history', duplicateConfirmed: false
    });
    if (data.matches.length >= 6) break;
  }
}

function executeTool(item, action, history) {
  const { name, args } = action;
  check(Object.hasOwn(toolFields, name) && args && typeof args === 'object' && !Array.isArray(args) &&
    Object.keys(args).every(key => toolFields[name].includes(key)), 400, 'Invalid tool arguments.');
  const candidates = item.evidence.filter(row => row.tool === 'candidate');
  const collected = item.evidence.findLast(row => row.tool === 'collect');
  if (name === 'candidate') {
    check(collected?.data.available && candidates.length < 2 && !candidates.some(row => row.data.passed),
      400, 'An available report and an unused attempt are required for an isolated candidate.');
    if (candidates.length) {
      event(item, 'agent', 'repair_retry', 'Reassessing after the first candidate failed.', {
        previousEvidenceId: candidates[0].id, failures: candidates[0].data.assertions.filter(test => !test.passed)
      });
    }
  }
  const began = performance.now();
  const result = sandboxTool(name, args, {
    ...item.fixture, forceIncomplete: item.fixture.forceIncomplete && candidates.length === 0,
    missingPaymentId: name === 'candidate' && item.fixture.missingPaymentId
  });
  if (name === 'knowledge') {
    addHistoricalMatches(result.data, history, item);
    if (result.data.matches.length) result.summary = 'Found related records. Verify their scope, revision and provenance before applying them.';
  }
  const id = 'ev-' + (item.evidence.length + 1);
  const record = { id, tool: name, ...result };
  item.evidence.push(record);
  if (name === 'dialer' && !item.classification) {
    classify(item, 'bug', 'The reported denial suggests a possible defect. The policy and configuration must determine whether it is expected.', [id]);
  }
  if (name === 'candidate') {
    item.review = {
      status: result.data.passed ? 'ready' : 'failed', title: result.data.review?.title || 'Collections candidate',
      diff: result.data.diff, tests: result.data.assertions, rules: result.data.appliedRules,
      description: result.data.review?.description || result.summary,
      evidenceId: id, mode: 'local-review'
    };
  }
  event(item, 'agent', 'tool_result', result.summary, { tool: name, evidenceId: id, durationMs: Math.round(performance.now() - began) });
}

function applyAction(item, actor, action, history) {
  check(action && typeof action === 'object' && !Array.isArray(action), 400, 'Malformed decision.');
  switch (action.kind) {
    case 'tool': executeTool(item, action, history); return true;
    case 'ask': {
      const question = boundedText(action.text, 1200);
      if (!item.prd) setStatus(item, 'waiting_for_input', item.requesterId, question);
      assistant(item, question);
      event(item, 'agent', 'clarification', question);
      return false;
    }
    case 'decide': finishDecision(item, action); return false;
    case 'prd': {
      const grounding = item.evidence.filter(row => row.tool === 'knowledge');
      check(['feature', 'enhancement'].includes(action.classification) && grounding.length &&
        item.messages.filter(row => row.actor !== 'agent').length >= 2, 400, 'A PRD requires conversation context and a knowledge check.');
      draft(item, action.sections);
      classify(item, action.classification, 'The conversation identifies a product outcome for stakeholder review.', grounding.map(row => row.id));
      assistant(item, 'The requirement draft is ready for stakeholder review. Please check the assumptions, acceptance criteria and measurement plan.');
      return false;
    }
    case 'conflict':
      proposeChange(item, actor, action.field, action.proposed);
      assistant(item, 'I recorded the proposed change and preserved the current requirement. The designated approver needs to resolve it.');
      return false;
    default: check(false, 400, 'Unknown decision action.');
  }
}

async function boundedDecision(decide, context, timeoutMs) {
  const controller = new AbortController();
  let timer;
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error('Decision timeout.'));
      }, timeoutMs);
    });
    return await Promise.race([decide({ ...context, signal: controller.signal }), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function runTurn(item, actor, text, { decide, history, mode, timeoutMs, retry }) {
  if (!retry) item.messages.push({ actor: actor.id, text, at: new Date().toISOString() });
  const started = performance.now();
  let status = 'budget_reached';
  let lastFailure = null;
  for (let step = 0; step < MAX_STEPS && performance.now() - started < 75_000; step += 1) {
    const began = performance.now();
    if (mode !== 'offline') item.modelCalls += 1;
    let action;
    try {
      const remaining = Math.max(1, 75_000 - (performance.now() - started));
      action = await boundedDecision(decide, { case: structuredClone(item), actor }, Math.min(timeoutMs, remaining));
    } catch (error) {
      status = /timeout/i.test(error?.message ?? '') ? 'timeout' : 'adapter_error';
      event(item, 'agent', 'model_error', status === 'timeout' ? 'Decision service timed out.' : 'Decision service returned no usable response.',
        { mode, durationMs: Math.round(performance.now() - began), status });
      break;
    }
    const actionName = typeof action?.kind === 'string' ? action.kind.slice(0, 30) : 'unknown';
    try {
      if (actionName === 'tool' && action.name !== 'candidate') {
        const repeated = item.evidence.slice(-1).some(row => row.tool === action.name &&
          row.requestArguments === JSON.stringify(action.args));
        check(!repeated, 400, 'That evidence was already retrieved.');
      }
      const more = applyAction(item, actor, action, history);
      if (more) item.evidence.at(-1).requestArguments = JSON.stringify(action.args);
      event(item, 'agent', 'agent_step', 'Decision step completed.', { mode, action: actionName,
        durationMs: Math.round(performance.now() - began),
        usage: Number.isFinite(action.usage?.input) && Number.isFinite(action.usage?.output) ? action.usage : null });
      if (!more) return;
    } catch (error) {
      status = 'rejected';
      event(item, 'agent', 'model_rejected', 'The proposed action failed validation.', {
        mode, action: actionName, reason: error.status ? error.message : 'Invalid argument or result shape.'
      });
      if (lastFailure) break;
      // Let a live adapter see the safe trace once, without granting any additional capability.
      lastFailure = error;
    }
  }
  if (item.review?.status === 'failed') {
    handoff(item, 'Candidate validation failed. Engineering needs to review the failed assertions and the source evidence.');
  } else if (item.review?.status === 'ready') {
    setStatus(item, 'needs_review', 'engineer', 'Review the passing candidate and its diff.');
  } else if (!item.prd) {
    setStatus(item, 'waiting_for_input', item.requesterId, 'The run stopped safely. Retry or add context.');
  }
  assistant(item, item.nextAction);
  event(item, 'agent', 'run_stopped', 'Run stopped with case context preserved.', { status, mode });
}
