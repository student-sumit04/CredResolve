import { randomUUID } from 'node:crypto';
import { boundedText, event, requireCondition as check } from './store.mjs';
import { reportedBaseline, reviewScopeMatches } from './case-facts.mjs';

export const classifications = ['bug', 'feature', 'enhancement', 'operational', 'duplicate'];
export const sections = [
  'problem', 'users', 'evidence', 'baseline', 'target', 'capabilities', 'alternatives', 'proposal',
  'dependencies', 'edgeCases', 'openQuestions', 'acceptance', 'reviewPolicy'
];

export function setStatus(item, status, owner, nextAction) {
  item.status = status;
  item.owner = owner;
  item.nextAction = nextAction;
}

export function classify(item, next, reason, ids) {
  check(classifications.includes(next), 400, 'Unrecognized classification.');
  const previous = item.classification;
  item.classification = next;
  item.reason = boundedText(reason, 1200);
  item.evidenceIds = ids;
  event(item, 'agent', previous && previous !== next ? 'reclassified' : 'classification',
    previous && previous !== next ? `Changed classification from ${previous} to ${next}.` : `Classified as ${next}.`,
    { previous, classification: next, reason, evidenceIds: ids });
}

export function draft(item, fields) {
  check(!item.prd, 409, 'Use a recorded change proposal to revise the existing PRD.');
  check(fields && typeof fields === 'object', 400, 'Missing requirement sections.');
  const baseline = reportedBaseline(item);
  const content = Object.fromEntries(sections.map(key => [key, key === 'baseline' ?
    baseline.text : boundedText(fields[key], 1400)]));
  item.prd = { version: 1, sections: content, baselineSource: baseline.source, conflicts: [], approved: false };
  setStatus(item, 'awaiting_approval', 'stakeholder', 'Mira needs to review the PRD.');
  event(item, 'agent', 'prd_drafted', 'Drafted PRD v1 from the case conversation.');
}

function version(item) {
  item.prdHistory.push(structuredClone(item.prd));
  item.prd.version += 1;
  item.prd.approved = false;
  delete item.prd.approvedBy;
}

export function proposeChange(item, actor, field, proposed) {
  check(item.prd && (actor.role === 'stakeholder' || actor.id === item.requesterId), 403,
    'An attributed stakeholder or requester note is required.');
  check(sections.includes(field), 400, 'Unknown requirement section.');
  const baseline = field === 'baseline' ? reportedBaseline(item) : null;
  const replacement = baseline ? baseline.text : boundedText(proposed, 1400);
  const previous = item.prd.sections[field];
  check(previous !== replacement, 400, 'The proposal matches the current decision.');
  check(!item.prd.conflicts.some(record => record.field === field && !record.resolution &&
    record.proposed === replacement), 409, 'This change is already pending.');
  version(item);
  const conflict = { id: randomUUID(), field, previous, proposed: replacement, actor: actor.id, resolution: null,
    ...(baseline ? { baselineSource: baseline.source } : {}) };
  item.prd.conflicts.push(conflict);
  setStatus(item, 'conflicted', 'stakeholder', 'Resolve the recorded requirement change before approval.');
  event(item, actor.id, 'requirement_conflict', 'Recorded a change proposal and preserved the current requirement.',
    { conflictId: conflict.id, field, version: item.prd.version });
}

function checkVersion(item, input) {
  check(item.prd && item.prd.version === input.version, 409, 'The PRD has a newer revision. Reload before continuing.');
}

function resolveConflict(item, actor, input) {
  check(actor.id === 'stakeholder', 403, 'Only the designated approver can resolve conflicts.');
  checkVersion(item, input);
  check(['keep', 'accept'].includes(input.choice), 400, 'Select which decision to keep.');
  const rationale = boundedText(input.reason, 700);
  const conflict = item.prd.conflicts.find(record => record.id === input.conflictId && !record.resolution);
  check(conflict, 409, 'This conflict is no longer pending.');
  const baseline = input.choice === 'accept' && conflict.field === 'baseline' ? reportedBaseline(item) : null;
  check(!baseline || conflict.proposed === baseline.text, 409,
    'The reported baseline changed. Record a new proposal before accepting it.');
  version(item);
  conflict.resolution = { choice: input.choice, rationale, actor: actor.id };
  if (baseline) {
    item.prd.sections.baseline = baseline.text;
    item.prd.baselineSource = baseline.source;
  } else if (input.choice === 'accept') {
    item.prd.sections[conflict.field] = conflict.proposed;
  }
  const pending = item.prd.conflicts.some(record => !record.resolution);
  setStatus(item, pending ? 'conflicted' : 'awaiting_approval', actor.id,
    pending ? 'Resolve the other pending changes.' : 'Review and approve the revised PRD.');
  event(item, actor.id, 'conflict_resolved', 'Recorded the stakeholder decision.', {
    conflictId: conflict.id, choice: input.choice, rationale, version: item.prd.version
  });
}

function approve(item, actor, input) {
  check(actor.id === 'stakeholder', 403, 'Only the designated approver can approve the PRD.');
  checkVersion(item, input);
  check(!item.prd.conflicts.some(record => !record.resolution), 409, 'Resolve pending conflicts before approval.');
  if (item.prd.approved) return;
  const approvalVersion = item.prd.version;
  item.prd.approved = true;
  item.prd.approvedBy = actor.id;
  item.tickets.filter(ticket => !['superseded', 'cancelled'].includes(ticket.status))
    .forEach(ticket => { ticket.status = 'superseded'; });
  const deliveryId = randomUUID();
  item.tickets.push(
    { id: deliveryId, title: 'Implement the approved workflow', status: 'todo', owner: 'engineer',
      acceptance: item.prd.sections.proposal, version: approvalVersion, dependsOn: [] },
    { id: randomUUID(), title: 'Validate against the acceptance criteria', status: 'todo', owner: 'engineer',
      acceptance: item.prd.sections.acceptance, version: approvalVersion, dependsOn: [deliveryId] }
  );
  setStatus(item, 'approved', 'engineer', 'Engineering can start the first ticket.');
  event(item, actor.id, 'prd_approved', 'Approved the revision and created two linked engineering tickets.',
    { version: approvalVersion });
}

function updateTicket(item, actor, input) {
  check(actor.role === 'engineer', 403, 'An engineer must update ticket status.');
  check(item.prd?.approved, 409, 'A current approval is required.');
  check(['in_progress', 'blocked', 'delivered'].includes(input.status), 400, 'Unsupported ticket status.');
  const ticket = item.tickets.find(entry => entry.id === input.ticketId && entry.version === item.prd.version);
  check(ticket, 404, 'Current ticket not found.');
  if (ticket.status === input.status) return;
  const reason = input.status === 'blocked' ? boundedText(input.reason, 700) :
    (input.reason ? boundedText(input.reason, 700) : '');
  const current = item.tickets.filter(entry => entry.version === item.prd.version);
  if (input.status !== 'blocked') {
    check(ticket.dependsOn.every(id => current.some(entry => entry.id === id && entry.status === 'delivered')),
      409, 'An upstream ticket is still outstanding.');
  }
  ticket.status = input.status;
  ticket.reason = reason;
  if (current.every(entry => entry.status === 'delivered')) {
    setStatus(item, 'verification', item.requesterId, 'Check the delivered result against your original request.');
  } else {
    const blocker = current.find(entry => entry.status === 'blocked');
    setStatus(item, 'in_progress', 'engineer', blocker ? `Resolve blocker: ${blocker.reason}` : 'Complete remaining tickets.');
  }
  event(item, actor.id, 'ticket_updated', `Updated ${ticket.title} to ${input.status}.`, { ticketId: ticket.id, reason });
}

function verify(item, actor, input) {
  check(actor.id === item.requesterId, 403, 'Only the original requester can verify the outcome.');
  check(item.status === 'verification', 409, 'This case is not pending verification.');
  check(typeof input.accepted === 'boolean', 400, 'Confirm or reject the result.');
  const reason = !input.accepted || input.reason ? boundedText(input.reason, 700) : 'Requester confirmed the outcome.';
  if (input.accepted) {
    check(item.review?.status !== 'accepted' || reviewScopeMatches(item), 409,
      'The accepted patch does not match the current case scope.');
    setStatus(item, 'closed', null, 'Requester confirmed the outcome.');
  } else {
    setStatus(item, 'reopened', 'engineer', 'Engineering must address the requester’s feedback.');
    if (item.review?.status === 'accepted') {
      const rejected = { ...structuredClone(item.review), status: 'rejected', rejectionReason: reason };
      (item.reviewHistory ??= []).push(rejected);
      item.repairCycle = (item.repairCycle ?? 0) + 1;
      item.review = null;
      setStatus(item, 'reopened', 'engineer', 'Investigate the rejected patch using the requester’s feedback.');
      event(item, actor.id, 'review_rejected', reason, { evidenceId: rejected.evidenceId, repairCycle: item.repairCycle });
    }
    if (item.prd?.approved && item.tickets.some(ticket => ticket.version === item.prd.version)) {
      const retryTicket = item.tickets.find(ticket => ticket.version === item.prd.version && ticket.dependsOn.length);
      if (retryTicket) {
        retryTicket.status = 'todo';
        retryTicket.reason = reason;
      }
    }
  }
  event(item, actor.id, input.accepted ? 'verified' : 'reopened', reason);
}

export function humanAction(item, actor, input) {
  check(item.status !== 'closed', 409, 'This case is closed.');
  switch (input.type) {
    case 'resolve_conflict': resolveConflict(item, actor, input); break;
    case 'approve': approve(item, actor, input); break;
    case 'ticket_status': updateTicket(item, actor, input); break;
    case 'verify': verify(item, actor, input); break;
    case 'follow_up': {
      check(item.owner, 409, 'There is no pending action.');
      const key = `${item.status}|${item.owner}|${item.nextAction}`;
      if (!item.events.some(entry => entry.type === 'follow_up' && entry.details.key === key)) {
        event(item, actor.id, 'follow_up', item.nextAction, { key, owner: item.owner });
      }
      break;
    }
    case 'accept_review':
      check(actor.role === 'engineer', 403, 'An engineer must review a patch.');
      check(item.status === 'needs_review' && item.review?.status === 'ready', 409, 'No passing patch is ready.');
      check(reviewScopeMatches(item), 409, 'The passing candidate does not match the current case scope.');
      item.review.status = 'accepted';
      setStatus(item, 'verification', item.requesterId, 'Review the passing sandbox result and confirm the outcome.');
      event(item, actor.id, 'review_accepted', 'Engineer accepted the isolated patch for requester verification.');
      break;
    default: check(false, 400, 'Unknown workflow action.');
  }
}
