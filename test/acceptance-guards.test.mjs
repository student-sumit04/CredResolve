import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEvaluationEnvironment } from '../scripts/evaluate.mjs';
import { localDecision } from '../src/reasoner.mjs';
import { sections } from '../src/workflow.mjs';

async function setup(t) {
  const env = await createEvaluationEnvironment({ mode: 'offline', filename: ':memory:' });
  t.after(() => env.close());
  return env;
}

test('a model citing the 19:15 log cannot verify a reported 17:00 denial', async t => {
  const env = await setup(t);
  await env.restart(async ({ case: item }) => item.evidence.length
    ? { kind: 'decide', classification: 'operational', outcome: 'verify', evidenceIds: ['ev-1'],
        reason: 'The 5 PM call was blocked by the 7 PM cutoff.' }
    : { kind: 'tool', name: 'dialer', args: {} });
  const result = await env.intake('Outbound calls are blocked at 5 PM today. Why was the dialer call denied?');
  assert.equal(result.status, 'waiting_for_input');
  assert.ok(result.events.some(entry => entry.type === 'model_rejected' && /scope|match/i.test(entry.details.reason)));
});

test('an incident for North rather than South does not inherit the South resolution', async t => {
  const env = await setup(t);
  const result = await env.intake('WhatsApp delivery receipts were delayed for the North team, not the South team, on 2026-11-15.');
  assert.notEqual(result.classification, 'duplicate');
  assert.notEqual(result.status, 'verification');
});

test('a matching wall-clock time in a different timezone is not the same call', async t => {
  const env = await setup(t);
  const result = await env.intake('The dialer denied outbound calls at 19:15 UTC on 2026-12-12.');
  assert.equal(result.status, 'waiting_for_input');
});

test('a correction makes a previously cited duplicate stale', async t => {
  const env = await setup(t);
  const initial = await env.intake('WhatsApp delivery receipts were delayed for the South team on 2026-11-15.');
  assert.equal(initial.classification, 'duplicate');
  const updated = await env.turn(initial.id, 'Correction: the affected team was North.', 'requester');
  assert.notEqual(updated.status, 'verification');
  assert.notEqual(updated.classification, 'duplicate');
});

test('a rejection archives the accepted patch and gives engineering a fresh bounded attempt', async t => {
  const env = await setup(t);
  const initial = await env.intake('The collection dashboard is showing incorrect numbers.');
  const candidate = await env.turn(initial.id, 'North, 2026-12-12, compared to the payments ledger.');
  assert.equal(candidate.status, 'needs_review');
  await env.action(initial.id, 'engineer', { type: 'accept_review' });
  const reopened = await env.action(initial.id, 'requester', {
    type: 'verify', accepted: false, reason: 'Our dashboard still reports the old total after review.'
  });
  assert.equal(reopened.status, 'reopened');
  assert.equal(reopened.owner, 'engineer');
  assert.equal(reopened.review, null);
  assert.equal(reopened.reviewHistory[0].evidenceId, candidate.review.evidenceId);
  assert.match(reopened.reviewHistory[0].rejectionReason, /old total/);
  assert.equal((await env.read(initial.id)).reviewHistory[0].status, 'rejected');
  const retried = await env.turn(initial.id, '', 'engineer', { action: 'retry' });
  assert.equal(retried.evidence.filter(entry => entry.tool === 'candidate').length, 2);
  assert.equal(retried.status, 'escalated', 'Identical previously rejected rules cannot go back to verification.');
  assert.notEqual(retried.review.status, 'ready');
});

test('a model-invented duration never becomes a PRD baseline', async t => {
  const env = await setup(t);
  await env.restart(async ({ case: item }) => {
    const replies = item.messages.filter(message => message.actor !== 'agent');
    if (replies.length === 1) return { kind: 'ask', text: 'What is the current handling time?' };
    if (!item.evidence.length) return { kind: 'tool', name: 'knowledge', args: { query: 'after-call notes' } };
    const fields = Object.fromEntries(sections.map(field => [field, 'Pending stakeholder review.']));
    return { kind: 'prd', classification: 'feature', sections: {
      ...fields, baseline: 'Agents currently spend 45 minutes per note.', target: 'Target 5 minutes per note.'
    } };
  });
  const initial = await env.intake('Help agents finish after-call notes.');
  const draft = await env.turn(initial.id, 'The current time is unknown. Our target is 5 minutes per note.');
  assert.equal(draft.status, 'awaiting_approval');
  assert.match(draft.prd.sections.baseline, /unknown/i);
  assert.doesNotMatch(draft.prd.sections.baseline, /45|5 minutes/);
});

test('a PRD preserves the reported current duration separately from its target', async t => {
  const env = await setup(t);
  const initial = await env.intake('We need AI to improve agent productivity.');
  const draft = await env.turn(initial.id, 'Operations agents spend 10 minutes per case writing after-call notes. Manual review before submission is required. Target 5 minutes.');
  assert.match(draft.prd.sections.baseline, /10 minutes/);
  assert.doesNotMatch(draft.prd.sections.baseline, /5 minutes/);
  assert.equal(draft.prd.baselineSource.actor, 'requester');
  assert.match(draft.prd.baselineSource.quote, /spend 10 minutes per case/);
});
