import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sandboxTool } from '../src/sandbox.mjs';

test('collections evidence reproduces the discrepancy for the requested reporting scope', () => {
  const result = sandboxTool('collect', { team: 'North', date: '2026-12-12' });
  assert.equal(result.data.dashboard.total, 1300);
  assert.deepEqual(result.data.ledger.map(row => row.paymentId), ['P1', 'P2', 'P2', 'P3']);
  assert.equal(result.data.reconciliation.expectedTotal, 800);
  assert.equal(result.data.reconciliation.discrepancy, 500);
  assert.equal(result.data.log.team, 'North');
});

test('unseeded reporting scopes return an evidence gap instead of another scope’s totals', () => {
  const result = sandboxTool('collect', { team: 'South', date: '2026-12-12' });
  assert.equal(result.data.available, false);
  assert.equal(result.data.dashboard, null);
  assert.deepEqual(result.data.ledger, []);
});

test('filtering failed payments leaves a real failing assertion and the original source unchanged', () => {
  const rules = { statusFilter: 'success', groupBy: 'event' };
  const result = sandboxTool('candidate', rules);
  assert.equal(result.data.passed, false);
  const assertion = result.data.assertions.find(check => check.name === 'Unique successful payment total');
  assert.equal(assertion.passed, false);
  assert.equal(assertion.actual, 1100);
  assert.equal(assertion.expected, 800);
  assert.equal(result.data.review, null);
  assert.equal(sandboxTool('collect').data.dashboard.total, 1300);
});

test('a passing fix retains different payments of equal value and produces a review artifact', () => {
  const result = sandboxTool('candidate', { statusFilter: 'success', groupBy: 'payment' });
  assert.equal(result.data.passed, true);
  assert.equal(result.data.actualTotal, 800);
  const assertion = result.data.assertions.find(check => check.name === 'Distinct payments with equal amounts');
  assert.equal(assertion.actual, 600);
  assert.equal(assertion.passed, true);
  assert.match(result.data.diff, /\+\s+"groupBy": "payment"/);
  assert.equal(result.data.review.mode, 'local-review');
  assert.equal(sandboxTool('collect').data.dashboard.total, 1300);
});

test('an intentional fault still runs assertions on the actual applied candidate', () => {
  const result = sandboxTool('candidate', { statusFilter: 'success', groupBy: 'payment' }, { forceIncomplete: true });
  assert.equal(result.data.faultInjected, true);
  assert.equal(result.data.requestedRules.groupBy, 'payment');
  assert.equal(result.data.appliedRules.groupBy, 'event');
  assert.equal(result.data.actualTotal, 1100);
  assert.equal(result.data.passed, false);
});

test('a payment without an identity requires reconciliation even with the correct candidate', () => {
  const result = sandboxTool('candidate', { statusFilter: 'success', groupBy: 'payment' }, { missingPaymentId: true });
  assert.equal(result.data.passed, false);
  const assertion = result.data.assertions.find(check => check.name === 'Successful events missing payment identities');
  assert.equal(assertion.actual, 1);
  assert.equal(assertion.passed, false);
  assert.equal(result.data.review, null);
  assert.equal(sandboxTool('collect', {}, { missingPaymentId: true }).data.reconciliation.expectedTotal, null);
});

test('candidate changes are limited to the two declared rule choices', () => {
  assert.throws(() => sandboxTool('candidate', { statusFilter: 'success', groupBy: 'customer' }), /candidate rules/i);
  assert.throws(() => sandboxTool('candidate', { statusFilter: 'success', groupBy: 'payment', overrideTests: true }), /candidate rules/i);
});

test('the same denial suggests different action when policy or configuration changes', () => {
  const initial = sandboxTool('dialer');
  assert.equal(initial.data.outcome, 'intentional_restriction');
  assert.equal(initial.data.configuration.cutoffHour, 19);
  assert.equal(initial.data.policies[0].cutoffHour, 19);

  const revised = sandboxTool('dialer', {}, { policyHour: 20, configurationHour: 19 });
  assert.equal(revised.data.outcome, 'configuration_issue');
  assert.equal(revised.data.denial.id, initial.data.denial.id);
  assert.equal(revised.data.configuration.cutoffHour, 19);
  assert.equal(revised.data.policies[0].cutoffHour, 20);
  assert.notEqual(initial.data.policies[0].id, revised.data.policies[0].id);

  const allowed = sandboxTool('dialer', {}, { policyHour: 20, configurationHour: 20 });
  assert.equal(allowed.data.outcome, 'suspected_bug');
});

test('missing or conflicting policies require review with the source records intact', () => {
  const missing = sandboxTool('dialer', {}, { policyHour: null });
  assert.equal(missing.data.outcome, 'policy_review');
  assert.deepEqual(missing.data.policies, []);
  const conflict = sandboxTool('dialer', {}, { conflictPolicy: true });
  assert.equal(conflict.data.outcome, 'policy_review');
  assert.deepEqual(conflict.data.policies.map(record => record.cutoffHour), [19, 20]);
});

test('knowledge lookup returns related records, sources and dates without claiming unsupported matches', () => {
  const result = sandboxTool('knowledge', { query: 'download reports export csv' });
  assert.ok(result.data.matches.some(match => match.type === 'capability' && match.effectiveOn && match.id));
  const unknown = sandboxTool('knowledge', { query: 'lunar lander cargo' });
  assert.deepEqual(unknown.data.matches, []);
});
