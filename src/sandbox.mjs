import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const DEFAULT_SCOPE = Object.freeze({ team: 'North', date: '2026-12-12' });
export const LIVE_RULES = Object.freeze(JSON.parse(readFileSync(
  new URL('../sandbox/collections.rules.json', import.meta.url), 'utf8'
)));

function collectionRows({ missingPaymentId }) {
  return [
    { eventId: 'E1', paymentId: 'P1', status: 'success', amount: 500 },
    { eventId: 'E2', paymentId: 'P2', status: 'success', amount: 300 },
    { eventId: 'E3', paymentId: missingPaymentId ? null : 'P2', status: 'success', amount: 300 },
    { eventId: 'E4', paymentId: 'P3', status: 'failed', amount: 200 },
  ];
}

function calculateTotal(rows, rules) {
  const seenPaymentIds = new Set();
  let total = 0;
  for (const row of rows) {
    if (rules.statusFilter === 'success' && row.status !== 'success') continue;
    if (rules.groupBy === 'payment' && row.paymentId !== null) {
      if (seenPaymentIds.has(row.paymentId)) continue;
      seenPaymentIds.add(row.paymentId);
    }
    total += row.amount;
  }
  return total;
}

function collectEvidence(args, fixture) {
  const { team = DEFAULT_SCOPE.team, date = DEFAULT_SCOPE.date } = args;
  if (typeof team !== 'string' || !team.trim() || team.length > 60 ||
      typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new TypeError('Provide a team and a reporting date in YYYY-MM-DD format.');
  }
  const scope = { team, date };
  if (team.trim().toLowerCase() !== DEFAULT_SCOPE.team.toLowerCase() || date !== DEFAULT_SCOPE.date) {
    return {
      title: 'Reporting scope unavailable',
      summary: 'The synthetic dashboard and ledger have no records for this team and date. Confirm the requested scope.',
      data: { scope, available: false, dashboard: null, ledger: [], reconciliation: null, log: null, source: null },
    };
  }

  const ledger = collectionRows(fixture);
  const actualTotal = calculateTotal(ledger, LIVE_RULES);
  const missingPaymentId = ledger.some(row => row.status === 'success' && row.paymentId === null);
  const expectedTotal = missingPaymentId ? null : calculateTotal(ledger, { statusFilter: 'success', groupBy: 'payment' });
  const discrepancy = expectedTotal === null ? null : actualTotal - expectedTotal;
  const summary = expectedTotal === null
    ? `Dashboard returned ₹${actualTotal}, but a successful ledger event is missing a payment ID. The correct total cannot be verified.`
    : `Dashboard returned ₹${actualTotal}. The ledger has ₹${expectedTotal} in unique confirmed payments.`;
  return {
    title: 'Collection dashboard and ledger',
    summary,
    data: {
      available: true,
      scope,
      dashboard: { id: 'DASH-20261212-NORTH', method: 'GET', status: 200, total: actualTotal, currency: 'INR' },
      ledger,
      reconciliation: { expectedTotal, actualTotal, discrepancy, missingPaymentId },
      log: { id: 'LOG-COLL-014', team: DEFAULT_SCOPE.team, date, eventCount: ledger.length, message: 'Dashboard aggregation completed from ledger events.' },
      source: { id: 'SRC-COLL-001', file: 'collections.rules.json', rules: { ...LIVE_RULES } },
    },
  };
}

function assertionResult(name, actual, expected) {
  try {
    assert.strictEqual(actual, expected);
    return { name, passed: true, actual, expected };
  } catch (error) {
    if (error.code !== 'ERR_ASSERTION') throw error;
    return { name, passed: false, actual, expected };
  }
}

function renderDiff(revised) {
  return [
    '--- a/sandbox/collections.rules.json',
    '+++ b/sandbox/collections.rules.json',
    '@@ -1,4 +1,4 @@',
    ' {',
    ...Object.entries(revised).flatMap(([key, value]) => {
      const suffix = key === 'statusFilter' ? ',' : '';
      if (LIVE_RULES[key] === value) return [`   "${key}": "${value}"${suffix}`];
      return [`-  "${key}": "${LIVE_RULES[key]}"${suffix}`, `+  "${key}": "${value}"${suffix}`];
    }),
    ' }',
  ].join('\n');
}

function validateCandidate(rules) {
  if (Object.keys(rules).length !== 2 || !['all', 'success'].includes(rules.statusFilter) ||
      !['event', 'payment'].includes(rules.groupBy)) {
    throw new TypeError('Candidate rules must contain only statusFilter (all or success) and groupBy (event or payment).');
  }
}

function testCandidate(requestedRules, fixture) {
  validateCandidate(requestedRules);
  const faultInjected = fixture.forceIncomplete === true;
  const appliedRules = faultInjected
    ? { statusFilter: 'success', groupBy: 'event' }
    : { statusFilter: requestedRules.statusFilter, groupBy: requestedRules.groupBy };
  const scopedLedger = collectionRows(fixture);
  const baselineTotal = calculateTotal(collectionRows({}), appliedRules);
  const actualTotal = calculateTotal(scopedLedger, appliedRules);
  const missingIds = scopedLedger.filter(row => row.status === 'success' && row.paymentId === null).length;
  const equalAmountRows = [
    { eventId: 'A', paymentId: 'EQUAL-A', status: 'success', amount: 300 },
    { eventId: 'B', paymentId: 'EQUAL-B', status: 'success', amount: 300 },
  ];
  const assertions = [
    assertionResult('Unique successful payment total', baselineTotal, 800),
    assertionResult('Distinct payments with equal amounts', calculateTotal(equalAmountRows, appliedRules), 600),
    assertionResult('Failed payments are excluded', calculateTotal([{ eventId: 'A', paymentId: 'FAILED', status: 'failed', amount: 150 }], appliedRules), 0),
    assertionResult('Successful events missing payment identities', missingIds, 0),
  ];
  const passed = assertions.every(check => check.passed);
  const diff = renderDiff(appliedRules);
  const failures = assertions.filter(check => !check.passed).map(check => check.name).join(', ');
  const summary = passed
    ? `All ${assertions.length} checks passed. The candidate is ready for local review.`
    : `Sandbox checks failed: ${failures}.`;
  return {
    title: passed ? 'Candidate verified' : 'Candidate failed validation',
    summary: faultInjected ? `Injected incomplete candidate. ${summary}` : summary,
    data: {
      passed, assertions, diff, requestedRules: { ...requestedRules }, appliedRules, faultInjected,
      actualTotal, expectedTotal: missingIds ? null : 800,
      review: passed ? {
        mode: 'local-review',
        title: 'Fix collections aggregation for confirmed payments',
        description: 'Aggregate unique successful payments in the collection dashboard. The change was tested against retries, equal-value payments and failed transactions.',
        productionChange: false,
      } : null,
    },
  };
}

function readDialer(fixture) {
  const {
    policyHour = 19, configurationHour = 19, conflictPolicy = false,
  } = fixture;
  if (![19, 20, null].includes(policyHour) || ![19, 20].includes(configurationHour)) {
    throw new TypeError('Sandbox cutoffs must be 19:00, 20:00, or absent (policy only).');
  }
  const timezone = 'Asia/Kolkata';
  const attemptedAt = '2026-12-12T19:15:00+05:30';
  const denial = {
    id: 'LOG-DIALER-1915',
    attemptedAt,
    timezone,
    event: 'OUTBOUND_CALL_DENIED',
    details: 'The dialer rejected the outbound attempt at its eligibility check.',
  };
  const configuration = { id: 'CFG-DIALER-NORTH', cutoffHour: configurationHour, timezone };
  const policy = cutoffHour => ({
    id: `POL-CALLS-${cutoffHour}`,
    cutoffHour,
    effectiveOn: '2026-12-01',
    owner: 'Policy team',
    timezone,
  });
  const policies = conflictPolicy
    ? [policy(19), policy(20)]
    : policyHour === null ? [] : [policy(policyHour)];

  let outcome = 'policy_review';
  let summary = policies.length
    ? 'Two effective policies disagree about the cutoff. The policy owner must reconcile them.'
    : 'No effective calling policy is available. Ask the policy owner to confirm the cutoff.';
  if (policies.length === 1 && policyHour !== configurationHour) {
    outcome = 'configuration_issue';
    summary = `The effective policy specifies ${policyHour}:00 and the dialer is configured for ${configurationHour}:00. Review the discrepancy with the policy and configuration owners.`;
  } else if (policies.length === 1 && policyHour === 19) {
    outcome = 'intentional_restriction';
    summary = 'The effective policy and dialer configuration both prohibit calls from 19:00. The observed 19:15 denial is expected.';
  } else if (policies.length === 1) {
    outcome = 'suspected_bug';
    summary = 'Both the effective policy and dialer configuration permit a 19:15 call. Investigate the unexpected denial.';
  }
  return { title: 'Dialer denial, configuration and policy', summary,
    data: { timezone, attemptedAt, configuration, policies, denial, outcome } };
}

const KNOWLEDGE = [
  {
    id: 'KB-CAP-EXPORT',
    type: 'capability',
    title: 'CSV download for standard reports',
    excerpt: 'Managers can download CSV exports of standard collection reports. Custom report types and row-level data exports are outside the existing capability.',
    source: 'Sandbox capability catalog',
    effectiveOn: '2026-11-20',
  },
  {
    id: 'KB-PRD-NOTES',
    type: 'prd',
    title: 'After-call note review',
    excerpt: 'Agents manually review drafted after-call notes before submission. Any automation of submission needs stakeholder review. No productivity baseline is established.',
    source: 'Sandbox product decisions',
    effectiveOn: '2026-12-01',
  },
  {
    id: 'KB-BUG-RECEIPTS',
    type: 'resolved_bug',
    incidentScope: { team: 'South', date: '2026-11-15' },
    title: 'WhatsApp delivery receipt delay',
    excerpt: 'For the sandbox South team on 2026-11-15, delayed WhatsApp delivery receipts recovered after the provider incident ended. This resolution applies to that incident window only.',
    source: 'Sandbox incident archive',
    effectiveOn: '2026-11-16',
  },
];

function terms(text) {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? [])
    .map(word => word.length > 4 ? word.replace(/s$/, '') : word)
    .filter(word => word.length >= 3);
}

function searchKnowledge({ query }) {
  if (typeof query !== 'string' || !query.trim() || query.length > 300) {
    throw new TypeError('Provide a nonempty knowledge query of up to 300 characters.');
  }
  const queryTerms = [...new Set(terms(query))];
  const matches = KNOWLEDGE.map(record => {
    const searchable = new Set(terms(`${record.title} ${record.excerpt}`));
    const matchedTerms = queryTerms.filter(word => searchable.has(word));
    return { ...record, matchedTerms };
  }).filter(record => record.matchedTerms.length > 0)
    .sort((a, b) => b.matchedTerms.length - a.matchedTerms.length || b.effectiveOn.localeCompare(a.effectiveOn));

  return {
    title: 'Historical knowledge',
    summary: matches.length
      ? `Found ${matches.length} potentially related sandbox records. Verify scope and dates before using them.`
      : 'No matching sandbox knowledge records. Ask for more evidence.',
    data: { query: query.trim(), matches },
  };
}

export function sandboxTool(name, args = {}, fixture = {}) {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    throw new TypeError('Sandbox tool arguments must be an object.');
  }
  switch (name) {
    case 'collect': return collectEvidence(args, fixture);
    case 'candidate': return testCandidate(args, fixture);
    case 'dialer': return readDialer(fixture);
    case 'knowledge': return searchKnowledge(args);
    default: throw new TypeError('Unknown sandbox tool.');
  }
}
