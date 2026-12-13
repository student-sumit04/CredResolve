import { performance } from 'node:perf_hooks';
import { boundedText, event, requireCondition as check } from './store.mjs';
import { classify, draft, proposeChange, setStatus } from './workflow.mjs';
import { sandboxTool } from './sandbox.mjs';
import { collectionScopeMatches, dialerScopeMatches, historicalScopeMatches } from './case-facts.mjs';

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

function currentCandidates(item) {
  return item.evidence.filter(row => row.tool === 'candidate' &&
    (row.data.repairCycle ?? 0) === (item.repairCycle ?? 0));
}

function retainsVerification(item) {
  const evidence = item.evidence.filter(row => item.evidenceIds.includes(row.id));
  if (item.classification === 'duplicate') {
    return evidence.some(row => row.tool === 'knowledge' &&
      row.data.matches.some(match => historicalScopeMatches(item, match)));
  }
  return evidence.every(row => row.tool !== 'dialer' || dialerScopeMatches(item, row.data));
}

function finishDecision(item, action) {
  const ids = registeredIds(item, action.evidenceIds);
  let reason = boundedText(action.reason, 1200);
  check(outcomes.includes(action.outcome), 400, 'Invalid decision outcome.');
  const connected = item.evidence.filter(row => ids.includes(row.id));
  const collection = connected.find(row => row.tool === 'collect' && row.data.reconciliation?.discrepancy);
  const attempt = currentCandidates(item).at(-1);
  for (const record of connected) {
    if ((record.tool === 'collect' && record.data.available) || record.tool === 'candidate') {
      const scope = record.data.scope ?? item.evidence.find(row => row.tool === 'collect' && row.data.available)?.data.scope;
      check(collectionScopeMatches(item, scope), 400, 'The collection evidence must match the requester’s team and date.');
    }
  }
  if (action.classification === 'bug' && action.outcome === 'escalate' && collection) {
    check(attempt && !attempt.data.faultInjected, 400,
      'Run an isolated candidate on the reproduced discrepancy. If the applied candidate was incomplete, validate one revised candidate.');
  }
  const dialing = connected.find(row => row.tool === 'dialer');
  if (dialing) {
    check(dialerScopeMatches(item, dialing.data), 400,
      'The recorded dialer denial does not match the reported time or date. Ask for the missing scope first.');
    const expectedClass = dialing.data.outcome === 'suspected_bug' ? 'bug' : 'operational';
    const expectedOutcome = dialing.data.outcome === 'intentional_restriction' ? 'verify' : 'escalate';
    check(action.classification === expectedClass && action.outcome === expectedOutcome, 400,
      'Decision conflicts with the verified calling evidence.');
    reason = dialing.data.observation ?? dialing.summary;
  }
  if (action.outcome === 'verify') {
    check(dialing?.data.outcome === 'intentional_restriction', 400, 'This case has no verified outcome.');
  }
  if (action.outcome === 'duplicate' || action.classification === 'duplicate') {
    const prior = connected.flatMap(row => row.tool === 'knowledge' ? row.data.matches : []);
    const matchedIncident = prior.find(match => historicalScopeMatches(item, match));
    check(action.outcome === 'duplicate' && action.classification === 'duplicate' &&
      matchedIncident, 400, 'Duplicate scope or incident is unconfirmed.');
    const { team, date } = matchedIncident.incidentScope;
    reason = 'The archived ' + matchedIncident.title + ' matches the reported ' + team + ' incident on ' + date + '.';
  }
  classify(item, action.classification, reason, ids);
  if (item.review?.status === 'ready' && action.classification === 'bug') {
    setStatus(item, 'needs_review', 'engineer', 'Review the candidate diff and passing tests.');
  } else if (action.outcome === 'escalate' || item.review?.status === 'failed') {
    handoff(item, item.review?.repeatsRejectedPatch ? 'The same patch passed the fixture again but was already rejected by the requester. Engineering needs new reproduction evidence or a different fix.' :
      dialing?.data.outcome === 'policy_review' ? 'Ask the policy owner to reconcile the calling policy before any change.' :
      'Engineering must review the evidence and the remaining failure or configuration discrepancy.');
  } else if (action.outcome === 'verify' || action.outcome === 'duplicate') {
    setStatus(item, 'verification', item.requesterId, 'Confirm whether the explanation addresses your original request.');
  } else {
    setStatus(item, 'waiting_for_input', item.requesterId, 'Provide additional evidence or ask engineering to investigate.');
  }
  assistant(item, reason + '\n\n' + item.nextAction);
}

function addHistoricalMatches(data, history, item) {
  for (const match of data.matches) {
    match.duplicateConfirmed = historicalScopeMatches(item, match);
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

function executeTool(item, actor, action, history) {
  const { name, args } = action;
  check(Object.hasOwn(toolFields, name) && args && typeof args === 'object' && !Array.isArray(args) &&
    Object.keys(args).every(key => toolFields[name].includes(key)), 400, 'Invalid tool arguments.');
  const candidates = currentCandidates(item);
  const collected = item.evidence.findLast(row => row.tool === 'collect');
  if (name === 'candidate') {
    check(!item.repairCycle || actor.role === 'engineer', 403, 'The engineer owns this reopened repair.');
    check(collected?.data.available && collectionScopeMatches(item, collected.data.scope) &&
      candidates.length < 2 && !candidates.some(row => row.data.passed && !row.data.repeatsRejectedPatch),
    400, 'A matching collection report and an unused attempt are required for an isolated candidate.');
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
  if (name === 'dialer') {
    result.data.observation = result.summary;
    result.data.scopeConfirmed = dialerScopeMatches(item, result.data);
    if (!result.data.scopeConfirmed) result.summary = 'This sandbox log does not match a confirmed time for the reported denial. Ask for the incident time or date.';
  }
  if (name === 'candidate') {
    result.data.scope = collected.data.scope;
    result.data.repairCycle = item.repairCycle ?? 0;
    result.data.repeatsRejectedPatch = (item.reviewHistory ?? []).some(review =>
      review.status === 'rejected' && review.diff === result.data.diff);
    if (result.data.repeatsRejectedPatch) {
      result.data.review = null;
      result.title = 'Previously rejected patch retested';
      result.summary = 'These rules reproduce a previously rejected patch. Test results are retained, but this is not a revised candidate.';
    }
  }
  const id = 'ev-' + (item.evidence.length + 1);
  const record = { id, tool: name, ...result };
  item.evidence.push(record);
  if (name === 'dialer' && !item.classification) {
    classify(item, 'bug', 'The reported denial suggests a possible defect. The policy and configuration must determine whether it is expected.', [id]);
  }
  if (name === 'candidate') {
    item.review = {
      status: result.data.passed && !result.data.repeatsRejectedPatch ? 'ready' : 'failed',
      title: result.data.review?.title || result.title,
      diff: result.data.diff, tests: result.data.assertions, rules: result.data.appliedRules,
      description: result.data.review?.description || result.summary,
      evidenceId: id, scope: result.data.scope, mode: 'local-review',
      repeatsRejectedPatch: result.data.repeatsRejectedPatch
    };
  }
  event(item, 'agent', 'tool_result', result.summary, { tool: name, evidenceId: id, durationMs: Math.round(performance.now() - began) });
}

function applyAction(item, actor, action, history) {
  check(action && typeof action === 'object' && !Array.isArray(action), 400, 'Malformed decision.');
  switch (action.kind) {
    case 'tool': executeTool(item, actor, action, history); return true;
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
  if (item.status === 'verification' && !retainsVerification(item)) {
    item.classification = null;
    item.evidenceIds = [];
    item.reason = '';
    setStatus(item, 'waiting_for_input', item.requesterId, 'Confirm the corrected scope before verification.');
    event(item, 'agent', 'verification_invalidated', 'The new case context no longer matches the evidence used for verification.');
  }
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
    handoff(item, item.review.repeatsRejectedPatch ?
      'The previously rejected patch was retested. Engineering needs new reproduction evidence or a different fix.' :
      'Candidate validation failed. Engineering needs to review the failed assertions and the source evidence.');
  } else if (item.review?.status === 'ready') {
    setStatus(item, 'needs_review', 'engineer', 'Review the passing candidate and its diff.');
  } else if (!item.prd && item.status !== 'reopened') {
    setStatus(item, 'waiting_for_input', item.requesterId, 'The run stopped safely. Retry or add context.');
  }
  assistant(item, item.nextAction);
  event(item, 'agent', 'run_stopped', 'Run stopped with case context preserved.', { status, mode });
}
