const $ = (id) => document.getElementById(id);
const statusLabels = {
  open: 'Open',
  waiting_for_input: 'Waiting for input',
  investigating: 'Investigating',
  needs_review: 'Needs review',
  escalated: 'Escalated',
  awaiting_approval: 'Awaiting approval',
  conflicted: 'Conflict open',
  approved: 'Approved',
  in_progress: 'In progress',
  verification: 'Awaiting verification',
  reopened: 'Reopened',
  closed: 'Closed',
  todo: 'To do',
  blocked: 'Blocked',
  delivered: 'Delivered',
  superseded: 'Superseded',
};
const classificationLabels = {
  bug: 'Bug',
  feature: 'New feature',
  enhancement: 'Enhancement',
  operational: 'Operational issue',
  duplicate: 'Duplicate',
};
const sectionLabels = {
  problem: 'Problem',
  users: 'Affected users',
  evidence: 'Evidence',
  baseline: 'Current baseline',
  target: 'Target outcome',
  capabilities: 'Existing capabilities',
  alternatives: 'Alternatives',
  proposal: 'Proposed approach',
  dependencies: 'Dependencies',
  edgeCases: 'Edge cases',
  openQuestions: 'Unanswered questions',
  acceptance: 'Acceptance criteria',
  reviewPolicy: 'Review policy',
};
const examples = [
  { number: '01', name: 'Dashboard numbers', detail: 'Investigate a mismatch', text: 'The collection dashboard is showing incorrect numbers.' },
  { number: '02', name: 'Agent productivity', detail: 'Clarify a product request', text: 'We need AI to improve agent productivity.' },
  { number: '03', name: '7 PM calling restriction', detail: 'Check policy and configuration', text: 'The system is not allowing agents to call customers after 7 PM. Please fix this.' },
  { number: '04', name: 'Stakeholder conflict', detail: 'Disagree with the PRD', text: 'I want after-call notes submitted automatically without agent review.' },
  { number: '05', name: 'Failed autonomous fix', detail: 'Inject a bad candidate', text: 'The collection dashboard is showing incorrect numbers.', missingPaymentId: true, forceIncomplete: true },
];
const initialFixture = { policyHour: 19, configurationHour: 19, conflictPolicy: false, missingPaymentId: false, forceIncomplete: false };
const state = { actors: [], actor: null, cases: [], current: null, fixture: { ...initialFixture }, busy: false, pendingOnly: false, pullRequestTarget: null };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function button(label, handler, className = 'neutral') {
  const node = el('button', className, label);
  node.type = 'button';
  node.disabled = state.busy;
  node.addEventListener('click', handler);
  return node;
}

function displayLabel(value) {
  return String(value ?? '').replaceAll('_', ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (char) => char.toUpperCase());
}

function actorName(actor) {
  if (!actor) return '';
  if (typeof actor === 'object') return actor.name || actorName(actor.id);
  if (['agent', 'assistant', 'system'].includes(actor)) return 'Resolve';
  return state.actors.find(({ id }) => id === actor)?.name || displayLabel(actor);
}

function casePath(id) {
  return `/api/cases/${encodeURIComponent(id)}`;
}

async function api(path, data) {
  const response = await fetch(path, data === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`);
  return payload;
}

function notice(message, isError = false, retry = null) {
  const node = $('notice');
  node.hidden = !message;
  node.classList.toggle('error', isError);
  node.replaceChildren();
  if (!message) return;
  node.append(el('div', '', message));
  if (retry) node.append(button('Retry', retry, 'neutral'));
}

function syncControls() {
  const busy = state.busy;
  document.querySelectorAll('button, select, input, textarea').forEach((control) => {
    if (busy) {
      if (control.disabled) return;
      control.disabled = true;
      control.dataset.busyDisabled = '1';
    } else if (control.dataset.busyDisabled) {
      control.disabled = false;
      delete control.dataset.busyDisabled;
    }
  });
  $('case-panel').setAttribute('aria-busy', String(busy));
}

async function work(fn, progress = '') {
  if (state.busy) return;
  state.busy = true;
  notice(progress);
  syncControls();
  let failure;
  try {
    await fn();
  } catch (error) {
    failure = error.message;
  } finally {
    state.busy = false;
    syncControls();
    render();
  }
  if (failure) notice(failure, true);
  else if ($('notice').textContent === progress) notice('');
  return !failure;
}

function pill(label, kind = '') {
  return el('span', `pill ${kind}`, label);
}

function statusPill(status) {
  const kind = {
    closed: 'positive', approved: 'positive', delivered: 'positive',
    conflicted: 'negative', escalated: 'negative', blocked: 'negative',
    waiting_for_input: 'warning', awaiting_approval: 'warning', verification: 'warning',
    needs_review: 'warning', reopened: 'info', investigating: 'info', in_progress: 'info',
  }[status];
  return pill(statusLabels[status] || displayLabel(status), kind || '');
}

function setMode(mode) {
  const label = $('model-mode');
  const normalized = String(mode || '').toLowerCase();
  const local = ['offline', 'local', 'local reasoning', 'deterministic'].includes(normalized);
  const replay = normalized.includes('replay');
  const live = normalized.includes('live') || normalized.includes('openai') || normalized.includes('codex');
  label.textContent = live ? 'Live model' : replay ? 'Seeded replay' : local ? 'Local reasoning' : displayLabel(mode || 'Model unavailable');
  label.classList.toggle('live', live);
  label.classList.toggle('replay', !live);
  label.title = mode || '';
}

function renderIdentity(session) {
  state.actors = session.actors ?? state.actors;
  state.actor = session.actor ?? state.actor;
  state.pullRequestTarget = session.pullRequestTarget ?? null;
  setMode(session.mode);
  const select = $('role');
  select.replaceChildren(...state.actors.map((actor) => {
    const option = el('option', '', `${actor.name} · ${displayLabel(actor.role)}`);
    option.value = actor.id;
    return option;
  }));
  select.value = state.actor?.id ?? '';
  select.disabled = !state.actor;
}

async function loadCases() {
  const { cases } = await api('/api/cases');
  state.cases = cases;
}

function setCurrent(current) {
  state.current = current;
  const nextUrl = new URL(location.href);
  if (current) nextUrl.searchParams.set('case', current.id);
  else nextUrl.searchParams.delete('case');
  history.replaceState(null, '', nextUrl);
}

async function openCase(id) {
  await work(async () => {
    const { case: selected } = await api(casePath(id));
    $('message').value = '';
    setCurrent(selected);
  }, 'Loading case…');
  $('case-panel').focus({ preventScroll: false });
}

function startNewCase() {
  if (state.busy) return;
  setCurrent(null);
  state.fixture = { ...initialFixture };
  $('message').value = '';
  notice('');
  render();
  $('message').focus();
}

function renderCaseList() {
  const pendingStatuses = new Set(['open', 'waiting_for_input', 'needs_review', 'escalated', 'awaiting_approval', 'conflicted', 'approved', 'verification', 'reopened']);
  const list = state.pendingOnly ? state.cases.filter(({ status }) => pendingStatuses.has(status)) : state.cases;
  $('show-all').setAttribute('aria-pressed', String(!state.pendingOnly));
  $('show-pending').setAttribute('aria-pressed', String(state.pendingOnly));
  $('case-list').replaceChildren(...(list.length ? list.map((item) => {
    const row = button('', () => openCase(item.id), 'case-item');
    row.setAttribute('aria-current', String(item.id === state.current?.id));
    const detail = el('span', 'case-item-content');
    detail.append(el('span', 'case-item-title', item.title || item.id), statusPill(item.status));
    row.append(el('span', 'case-item-icon'), detail);
    return row;
  }) : [el('p', 'list-empty', state.pendingOnly ? 'No cases need action.' : 'No cases yet.')]));
}

function pickExample(example) {
  if (state.busy) return;
  if (example.number === '04') {
    if (!state.current?.prd) {
      notice('Open a case with a draft PRD first. Scenario 02 can create one for after-call notes.', true);
      return;
    }
    if (state.actor?.id !== 'sponsor') notice('Switch to the second stakeholder to send a separately attributed requirement.');
  } else {
    setCurrent(null);
    state.fixture.missingPaymentId = Boolean(example.missingPaymentId);
    state.fixture.forceIncomplete = Boolean(example.forceIncomplete);
    notice(example.forceIncomplete ? 'The first sandbox candidate will be incomplete. The ledger also contains an unresolved payment ID.' : '');
    render();
  }
  $('message').value = example.text;
  $('message').focus();
}

function renderDemoControls() {
  const controls = examples.map((example) => {
    const item = button('', () => pickExample(example), 'demo-button');
    const code = el('span', 'demo-code', example.number);
    code.setAttribute('aria-hidden', 'true');
    item.append(code, el('span', 'demo-label', example.name));
    return item;
  });
  const fixtureOptions = [
    { key: 'policyHour', name: 'Policy cutoff for new cases', select: true },
    { key: 'configurationHour', name: 'Dialer cutoff for new cases', select: true },
    { key: 'conflictPolicy', name: 'Conflicting policy records' },
    { key: 'forceIncomplete', name: 'Inject incomplete first fix' },
    { key: 'missingPaymentId', name: 'Unresolved payment ID' },
  ].map(({ key, name, select }) => {
    const label = el('label', 'demo-option');
    const field = el(select ? 'select' : 'input');
    if (select) {
      for (const [hour, caption] of [[19, '19:00'], [20, '20:00'], ...(key === 'policyHour' ? [[null, 'Unknown']] : [])]) {
        const option = el('option', '', caption);
        option.value = String(hour);
        field.append(option);
      }
      field.value = String(state.fixture[key]);
      label.append(el('span', '', name), field);
      field.addEventListener('change', () => { state.fixture[key] = field.value === 'null' ? null : Number(field.value); });
    } else {
      field.type = 'checkbox';
      field.checked = state.fixture[key];
      label.append(field, el('span', '', name));
      field.addEventListener('change', () => { state.fixture[key] = field.checked; });
    }
    field.disabled = state.busy;
    return label;
  });
  $('demo-controls').replaceChildren(...controls, ...fixtureOptions);
}

function intakeCard() {
  const card = el('section', 'intake');
  const grid = el('div', 'intake-grid');
  const icons = ['chart', 'notes', 'clock'];
  for (const [index, example] of examples.slice(0, 3).entries()) {
    const entry = button('', () => pickExample(example), 'intake-button');
    const icon = el('span', `example-icon ${icons[index]}`);
    icon.setAttribute('aria-hidden', 'true');
    const copy = el('span', 'example-copy');
    copy.append(el('strong', '', example.name), el('span', 'example-detail', example.detail));
    const arrow = el('span', 'example-arrow', '↗');
    arrow.setAttribute('aria-hidden', 'true');
    entry.append(icon, copy, arrow);
    grid.append(entry);
  }
  card.append(el('h2', '', 'Start with an example'), grid);
  return card;
}

function formatTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return '';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function timestamp(at) {
  const node = el('time', '', formatTime(at));
  if (at) node.dateTime = at;
  return node;
}

function renderConversation(current) {
  const panel = $('case-panel');
  panel.classList.toggle('intake-panel', !current);
  panel.classList.toggle('active-case', Boolean(current));
  const canWrite = current ? current.status !== 'closed' : state.actor?.role === 'requester';
  $('message').readOnly = !canWrite;
  $('send').disabled = !canWrite;
  if (!current) {
    $('case-meta').textContent = 'Intake';
    $('case-title').textContent = 'Report an operations issue';
    $('case-description').textContent = state.actor?.role === 'requester'
      ? 'Describe what happened, who it affects, or what you would like to improve.'
      : 'Switch to a requester identity to open a case.';
    $('conversation').replaceChildren(intakeCard());
    $('message-label').textContent = 'Problem description';
    $('message').placeholder = 'Describe the problem in your own words…';
    $('send').textContent = 'Start investigation ↗';
    return;
  }
  $('case-meta').replaceChildren(el('span', '', `Case ${String(current.id).slice(0, 8)}`), statusPill(current.status));
  $('case-title').textContent = current.title || 'Operations case';
  $('case-description').textContent = current.owner ? `Current owner · ${actorName(current.owner)}` : 'Conversation and updates for this case';
  $('conversation').replaceChildren(...(current.messages || []).map((message) => {
    const name = actorName(message.actor) || 'Participant';
    const actorId = typeof message.actor === 'object' ? message.actor.id : message.actor;
    const agent = ['agent', 'assistant', 'system', 'resolve'].includes(actorId);
    const row = el('article', `message ${agent ? 'agent' : ''}`);
    const avatar = el('div', 'avatar', agent ? '' : name.split(/\s+/).slice(0, 2).map((part) => part[0]).join(''));
    if (agent) avatar.append(el('span', 'check-icon'));
    avatar.setAttribute('aria-hidden', 'true');
    const body = el('div', 'message-body');
    const meta = el('div', 'message-meta');
    meta.append(el('strong', '', name), timestamp(message.at));
    body.append(meta, el('p', 'message-text', message.text));
    row.append(avatar, body);
    return row;
  }));
  $('message-label').textContent = 'Add context';
  $('message').placeholder = canWrite
    ? 'Answer a question, add evidence, or share a requirement…'
    : 'The requester has confirmed the outcome.';
  $('send').textContent = 'Send update ↗';
  requestAnimationFrame(() => {
    const conversation = $('conversation');
    if (conversation.clientHeight < conversation.scrollHeight) conversation.scrollTop = conversation.scrollHeight;
  });
}

function card(title, variant = '') {
  const node = el('section', `card ${variant}`);
  node.append(el('h3', '', title));
  return node;
}

function artifact(value) {
  const block = el('div', 'artifact-section');
  if (value == null || value === '') return block;
  if (typeof value === 'object' && !Array.isArray(value)) {
    block.append(el('pre', '', JSON.stringify(value, null, 2)));
  } else if (Array.isArray(value)) {
    const list = el('ul');
    for (const item of value) list.append(el('li', '', typeof item === 'object' ? JSON.stringify(item) : item));
    block.append(list);
  } else {
    block.append(el('p', 'muted', value));
  }
  return block;
}

function renderDecision(current) {
  const node = card('Current decision', 'current');
  const tags = el('div', 'card-row');
  tags.append(pill(classificationLabels[current.classification] || 'Unclassified', 'info'));
  node.append(tags);
  if (current.reason) node.append(el('p', 'reason', current.reason));
  if (current.nextAction) node.append(el('h4', '', 'Next step'), artifact(current.nextAction));
  const interrupted = current.events?.at(-1)?.type === 'run_stopped' &&
    ['timeout', 'adapter_error', 'rejected', 'budget_reached'].includes(current.events.at(-1).details?.status);
  if (interrupted && current.status === 'waiting_for_input') {
    const controls = el('div', 'card-controls');
    controls.append(button('Retry investigation', () => retryInvestigation(current), 'secondary'));
    node.append(controls);
  }
  if (state.actor?.role === 'engineer' && current.status === 'reopened' && current.repairCycle) {
    const controls = el('div', 'card-controls');
    controls.append(button('Investigate rejected patch', () => retryInvestigation(current), 'primary'));
    node.append(controls);
  }
  if (current.evidenceIds?.length) {
    const sources = el('div', 'evidence-tags');
    for (const id of current.evidenceIds) {
      const source = el('a', 'inline-ref', id);
      source.href = `#${encodeURIComponent(`evidence-${id}`)}`;
      source.addEventListener('click', (event) => {
        const record = $(`evidence-${id}`);
        if (!record) return;
        event.preventDefault();
        record.open = true;
        record.scrollIntoView({ block: 'nearest' });
        record.querySelector('summary').focus();
      });
      sources.append(source);
    }
    node.append(sources);
  }
  return node;
}

function renderEvidence(evidence) {
  const node = card(`Evidence (${evidence.length})`);
  for (const item of evidence) {
    const row = el('details', 'nested evidence-record');
    row.id = `evidence-${item.id}`;
    const title = el('summary', '', item.title || item.id);
    title.append(el('span', 'inline-ref', item.id));
    row.append(title);
    if (item.summary) row.append(el('p', 'muted', item.summary));
    if (item.data !== undefined) {
      row.append(renderEvidenceFacts(item.data));
      const raw = el('details', 'raw-evidence');
      raw.append(el('summary', '', 'Raw evidence'), artifact(item.data));
      row.append(raw);
    }
    node.append(row);
  }
  return node;
}

function facts(entries) {
  const grid = el('dl', 'facts-grid');
  for (const [label, value] of entries) {
    const fact = el('div', 'fact');
    fact.append(el('dt', '', label), el('dd', '', value));
    grid.append(fact);
  }
  return grid;
}

function renderEvidenceFacts(data) {
  const content = document.createDocumentFragment();
  if (data?.reconciliation) {
    const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
    const { actualTotal, expectedTotal } = data.reconciliation;
    content.append(facts([
      ['Dashboard total', money.format(actualTotal)],
      ['Unique successes', expectedTotal == null ? 'Unverified' : money.format(expectedTotal)],
    ]));
  }
  if (data?.configuration && Array.isArray(data.policies)) {
    const cutoff = data.policies.map(({ cutoffHour }) => `${cutoffHour}:00`).join(' / ');
    content.append(facts([
      ['Policy cutoff', cutoff || 'Unavailable'],
      ['Dialer cutoff', `${data.configuration.cutoffHour}:00`],
    ]));
  }
  if (Array.isArray(data?.assertions)) content.append(renderCheckResults(data.assertions));
  if (Array.isArray(data?.matches) && data.matches.length) {
    const list = el('ul', 'knowledge-list');
    for (const match of data.matches) {
      const row = el('li');
      row.append(el('strong', '', match.title), el('p', 'muted', match.excerpt));
      list.append(row);
    }
    content.append(list);
  }
  return content;
}

function renderCheckResults(checks) {
  const list = el('ul', 'check-results');
  for (const check of checks) {
    const row = el('li');
    const result = pill(check.passed ? 'Pass' : 'Fail', check.passed ? 'positive' : 'negative');
    row.append(el('span', '', check.name), result);
    if (!check.passed) row.append(el('span', 'check-values', `Expected ${check.expected} · Observed ${check.actual}`));
    list.append(row);
  }
  return list;
}

async function caseAction(action) {
  const id = state.current?.id;
  if (!id) return false;
  const updated = await work(async () => {
    const result = await api(`${casePath(id)}/actions`, action);
    setCurrent(result.case);
    await loadCases();
  }, 'Updating case…');
  if (updated) $('inspector-title').focus({ preventScroll: true });
  return updated;
}

function reasonDialog({ title, context, placeholder, confirm, onConfirm, choices = null }) {
  const dialog = el('dialog', 'dialog');
  dialog.setAttribute('aria-labelledby', 'dialog-title');
  const form = el('form');
  const heading = el('h2', '', title);
  heading.id = 'dialog-title';
  form.append(heading);
  if (context) form.append(el('p', 'muted', context));
  const selection = el('select');
  if (choices) {
    const selectionLabel = el('label', '', 'Decision');
    selection.id = 'dialog-choice';
    selectionLabel.htmlFor = selection.id;
    for (const [value, label] of choices) {
      const option = el('option', '', label);
      option.value = value;
      selection.append(option);
    }
    form.append(selectionLabel, selection);
  }
  const textarea = el('textarea');
  textarea.id = 'dialog-reason';
  textarea.required = true;
  textarea.maxLength = 700;
  textarea.rows = 3;
  textarea.placeholder = placeholder || 'Explain the decision…';
  const reasonLabel = el('label', '', 'Reason');
  reasonLabel.htmlFor = textarea.id;
  const controls = el('div', 'dialog-actions');
  const cancel = button('Cancel', () => dialog.close());
  const submit = el('button', 'primary', confirm);
  submit.type = 'submit';
  controls.append(cancel, submit);
  form.append(reasonLabel, textarea, controls);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const reason = textarea.value.trim();
    if (!reason) {
      textarea.focus();
      return;
    }
    dialog.close();
    onConfirm(reason, selection.value);
  });
  dialog.append(form);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

function confirmPublication(target) {
  const dialog = el('dialog', 'dialog');
  dialog.setAttribute('aria-labelledby', 'publish-title');
  const form = el('form');
  const title = el('h2', '', 'Publish a sandbox draft PR');
  title.id = 'publish-title';
  const destination = el('p', '', `${target.repository} · base ${target.base}`);
  const scope = el('p', 'muted', 'This sends the tested collections change and its review summary to GitHub on a new branch. The draft waits for human review.');
  const controls = el('div', 'dialog-actions');
  const cancel = button('Cancel', () => dialog.close());
  cancel.autofocus = true;
  const publish = el('button', 'primary', 'Publish draft PR');
  publish.type = 'submit';
  controls.append(cancel, publish);
  form.append(title, destination, scope, controls);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    dialog.close();
    caseAction({ type: 'publish_review', confirm: true, repository: target.repository, base: target.base });
  });
  dialog.append(form);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

function pullRequestLink(pullRequest) {
  if (!pullRequest?.url) return null;
  try {
    const url = new URL(pullRequest.url);
    const path = url.pathname.match(/^\/[\w.-]+\/[\w.-]+\/pull\/([1-9]\d*)\/?$/);
    if (url.origin !== 'https://github.com' || !path || url.username || url.password || url.search || url.hash ||
      Number(path[1]) !== pullRequest.number) return null;
    const link = el('a', 'neutral', `${pullRequest.draft ? 'Draft pull request' : 'Pull request'} #${pullRequest.number} ↗`);
    link.href = url.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  } catch {
    return null;
  }
}

function renderPrdSections(prd) {
  const list = document.createDocumentFragment();
  for (const [field, value] of Object.entries(prd.sections || {})) {
    if (value == null || value === '') continue;
    const row = el('div', 'nested');
    row.append(el('h4', '', sectionLabels[field] || displayLabel(field)), artifact(value));
    if (field === 'baseline' && prd.baselineSource) {
      row.append(el('p', 'muted', 'Source: ' + actorName(prd.baselineSource.actor) +
        (prd.baselineSource.at ? ' · ' + formatTime(prd.baselineSource.at) : '')));
    }
    list.append(row);
  }
  return list;
}

function renderPRD(current) {
  const { prd } = current;
  const node = card(`Product requirements · v${prd.version}`);
  const unresolved = (prd.conflicts || []).filter((item) => !item.resolution);
  const phase = unresolved.length ? 'Conflict open' : prd.approved ? 'Approved' : 'Draft';
  node.append(pill(phase, unresolved.length ? 'negative' : prd.approved ? 'positive' : 'info'));
  const mayApprove = state.actor?.id === 'stakeholder';
  if (mayApprove && !unresolved.length && !prd.approved) {
    const controls = el('div', 'card-controls');
    controls.append(button(`Approve v${prd.version}`, () => caseAction({ type: 'approve', version: prd.version }), 'primary'));
    node.append(controls);
  }
  const sections = el('details', 'nested');
  sections.append(el('summary', '', 'Read current requirements'), renderPrdSections(prd));
  node.append(sections);
  for (const conflict of prd.conflicts || []) {
    const item = el('div', 'nested');
    item.append(el('h4', '', `Conflict · ${sectionLabels[conflict.field] || displayLabel(conflict.field)}`));
    item.append(el('p', 'muted', 'Previous agreement'), artifact(conflict.previous));
    item.append(el('p', 'muted', `Proposed by ${actorName(conflict.actor) || 'stakeholder'}`), artifact(conflict.proposed));
    if (conflict.resolution) {
      item.append(el('p', 'muted', 'Recorded resolution'), artifact(conflict.resolution));
    } else {
      const controls = el('div', 'card-controls');
      if (mayApprove) controls.append(button('Resolve conflict', () => reasonDialog({
        title: 'Resolve stakeholder conflict',
        context: 'Your decision creates a new version for approval.',
        confirm: 'Save decision',
        choices: [['keep', 'Keep previous agreement'], ['accept', 'Use proposed requirement']],
        onConfirm: (reason, choice) => caseAction({ type: 'resolve_conflict', conflictId: conflict.id, choice, reason, version: prd.version }),
      }), 'secondary'));
      else controls.append(el('p', 'muted', 'The designated stakeholder must resolve this before approval.'));
      item.append(controls);
    }
    node.append(item);
  }
  const older = (current.prdHistory || []).filter((version) => version.version !== prd.version);
  if (older.length) {
    const history = el('details', 'nested');
    history.append(el('summary', '', `Previous versions (${older.length})`));
    for (const previous of [...older].reverse()) {
      const row = el('details', 'nested');
      row.append(el('summary', '', `Version ${previous.version}`), renderPrdSections(previous));
      history.append(row);
    }
    node.append(history);
  }
  return node;
}

function renderReview(current) {
  const { review } = current;
  const node = card('Sandbox review');
  const tone = { failed: 'negative', ready: 'positive', accepted: 'positive' }[review.status] || 'info';
  const labels = { failed: 'Validation failed', ready: 'Tests passing', accepted: 'Accepted' };
  node.append(pill(labels[review.status] || displayLabel(review.status || 'Review available'), tone));
  if (review.description || review.summary) node.append(artifact(review.description || review.summary));
  for (const [field, caption] of [['diff', 'Candidate diff'], ['tests', 'Regression results'], ['handoff', 'Investigation handoff']]) {
    if (!review[field]) continue;
    const block = el('details', 'nested');
    if (field === 'tests') block.open = true;
    const body = field === 'tests' && Array.isArray(review[field]) ? renderCheckResults(review[field]) :
      typeof review[field] === 'string' ? el('pre', '', review[field]) : artifact(review[field]);
    block.append(el('summary', '', caption), body);
    node.append(block);
  }
  if (review.status || review.diff) {
    const controls = el('div', 'card-controls');
    if (state.actor?.id === 'engineer' && current.status === 'needs_review' && review.status === 'ready') {
      controls.append(button('Accept tested patch', () => caseAction({ type: 'accept_review' }), 'primary'));
      const target = state.pullRequestTarget;
      if (target?.repository && target?.base && !review.pullRequest) {
        controls.append(button('Create GitHub draft PR', () => confirmPublication(target), 'secondary'));
      }
    }
    const published = pullRequestLink(review.pullRequest);
    if (published) controls.append(published);
    controls.append(button('Download review report', () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(review, null, 2)], { type: 'application/json' }));
      const link = el('a');
      link.href = url;
      link.download = 'resolve-sandbox-review.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }));
    node.append(controls);
  }
  return node;
}

function renderReviewHistory(reviews) {
  const node = card('Previous patch reviews');
  for (const review of reviews) {
    const row = el('details', 'nested');
    const heading = el('summary', '', review.title || 'Collections candidate');
    heading.append(el('span', 'inline-ref', review.evidenceId));
    row.append(heading, pill('Rejected', 'negative'), artifact(review.rejectionReason));
    if (review.diff) row.append(el('pre', '', review.diff));
    node.append(row);
  }
  return node;
}

function renderTickets(current) {
  const node = card(`Engineering tickets (${current.tickets.length})`);
  for (const ticket of current.tickets) {
    const block = el('div', 'nested');
    block.append(el('h4', '', ticket.title), statusPill(ticket.status));
    if (ticket.owner) block.append(el('p', 'muted', `Owner · ${actorName(ticket.owner)}`));
    if (ticket.acceptance) block.append(artifact(ticket.acceptance));
    if (ticket.dependsOn?.length) block.append(el('p', 'muted', `Depends on · ${[ticket.dependsOn].flat().join(', ')}`));
    if (ticket.reason) block.append(el('p', 'muted', ticket.reason));
    const dependencyMet = (ticket.dependsOn ?? []).every((id) => current.tickets.some((dependency) => dependency.id === id && dependency.status === 'delivered'));
    const active = ticket.version === current.prd?.version && current.prd?.approved;
    if (state.actor?.id === 'engineer' && active && current.status !== 'closed' && !['delivered', 'superseded'].includes(ticket.status)) {
      const controls = el('div', 'card-controls');
      const update = (status, reason) => caseAction({ type: 'ticket_status', ticketId: ticket.id, status, reason });
      if (ticket.status !== 'in_progress' && dependencyMet) controls.append(button('Start work', () => update('in_progress')));
      if (ticket.status === 'in_progress' && dependencyMet) controls.append(button('Mark delivered', () => update('delivered'), 'secondary'));
      if (!dependencyMet) controls.append(el('p', 'muted', 'Waiting on the upstream ticket.'));
      if (ticket.status !== 'blocked') controls.append(button('Report blocker', () => reasonDialog({
        title: 'Report engineering blocker',
        confirm: 'Record blocker',
        onConfirm: (reason) => update('blocked', reason),
      })));
      block.append(controls);
    }
    node.append(block);
  }
  return node;
}

function renderVerification() {
  const node = card('Requester verification', 'warning');
  node.append(el('p', 'muted', 'Check the delivered work against the original request before closing.'));
  const controls = el('div', 'card-controls');
  controls.append(
    button('Confirm resolution', () => caseAction({ type: 'verify', accepted: true }), 'primary'),
    button('Reopen case', () => reasonDialog({
      title: 'Reopen this case',
      placeholder: 'What still fails or is missing?',
      confirm: 'Reopen case',
      onConfirm: (reason) => caseAction({ type: 'verify', accepted: false, reason }),
    }), 'danger'),
  );
  node.append(controls);
  return node;
}

function renderTimeline(events) {
  const node = card('Audit history');
  const list = el('ol', 'trace');
  for (const event of [...events].reverse()) {
    const item = el('li');
    item.append(el('strong', '', event.summary || displayLabel(event.type)));
    const name = actorName(event.actor);
    if (name) item.append(el('p', 'muted', name));
    item.append(timestamp(event.at));
    if (event.details && Object.keys(event.details).length) {
      const detail = el('details');
      detail.append(el('summary', '', 'Event details'), artifact(event.details));
      item.append(detail);
    }
    list.append(item);
  }
  node.append(list);
  return node;
}

function renderInspector(current) {
  if (!current) {
    const empty = card('What happens next', 'empty');
    const stages = el('ol', 'intake-stages');
    for (const [title, detail] of [
      ['Clarify the request', 'Resolve asks for the context it needs.'],
      ['Gather evidence', 'Check records and see what informs the decision.'],
      ['Review the outcome', 'Approve, verify, or hand off unresolved work.'],
    ]) {
      const step = el('li');
      step.append(el('strong', '', title), el('p', 'muted', detail));
      stages.append(step);
    }
    empty.append(stages);
    $('inspection-content').replaceChildren(empty);
    return;
  }
  const cards = [renderDecision(current)];
  if (current.status === 'verification' && state.actor?.id === current.requesterId) cards.push(renderVerification());
  if (current.prd) cards.push(renderPRD(current));
  if (current.review) cards.push(renderReview(current));
  if (current.reviewHistory?.length) cards.push(renderReviewHistory(current.reviewHistory));
  if (current.tickets?.length) cards.push(renderTickets(current));
  if (current.evidence?.length) cards.push(renderEvidence(current.evidence));
  if (current.events?.length) cards.push(renderTimeline(current.events));
  if (current.status !== 'closed') {
    const controls = el('div', 'card-controls');
    controls.append(button('Check for follow-up', () => caseAction({ type: 'follow_up' })));
    cards.push(controls);
  }
  $('inspection-content').replaceChildren(...cards);
}

function render() {
  renderCaseList();
  renderDemoControls();
  renderConversation(state.current);
  renderInspector(state.current);
  syncControls();
}

async function retryInvestigation(current) {
  await work(async () => {
    const lastInput = current.messages.findLast(({ actor }) => actor !== 'agent');
    const result = await api(`${casePath(current.id)}/turn`, {
      action: 'retry', text: lastInput?.text ?? current.intake, requestId: crypto.randomUUID(),
    });
    setCurrent(result.case);
    await loadCases();
  }, 'Retrying with the preserved case context…');
}

function sendMessage() {
  const text = $('message').value.trim();
  if (!text || state.busy || $('message').readOnly) return;
  let id = state.current?.id;
  const requestId = crypto.randomUUID();
  async function send() {
    const ok = await work(async () => {
      if (!id) {
        const created = await api('/api/cases', { text, fixture: state.fixture });
        id = created.case.id;
        setCurrent(created.case);
        await loadCases();
        render();
      }
      const turn = await api(`${casePath(id)}/turn`, { text, requestId });
      setCurrent(turn.case);
      $('message').value = '';
      await loadCases();
    }, 'Reviewing the request and collecting relevant evidence…');
    if (ok) {
      $('message').focus({ preventScroll: true });
    } else if (id) {
      notice($('notice').textContent || 'The investigation was interrupted.', true, send);
    }
  }
  send();
}

$('new-case').addEventListener('click', startNewCase);
$('show-all').addEventListener('click', () => { state.pendingOnly = false; renderCaseList(); });
$('show-pending').addEventListener('click', () => { state.pendingOnly = true; renderCaseList(); });
$('composer').addEventListener('submit', (event) => {
  event.preventDefault();
  sendMessage();
});
$('message').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    $('composer').requestSubmit();
  }
});

$('role').addEventListener('change', async (event) => {
  const actorId = event.target.value;
  const previous = state.actor?.id;
  const ok = await work(async () => {
    renderIdentity(await api('/api/session', { actorId }));
    await loadCases();
    if (state.current && !state.cases.some(({ id }) => id === state.current.id)) {
      setCurrent(null);
      $('message').value = '';
    } else if (state.current) {
      setCurrent((await api(casePath(state.current.id))).case);
    }
  }, 'Switching demo identity…');
  if (!ok && previous) $('role').value = previous;
});

if (matchMedia('(max-width: 620px)').matches) $('demo-controls').closest('details').open = false;

await work(async () => {
  const session = await api('/api/session');
  renderIdentity(session.actor ? session : await api('/api/session', { actorId: 'requester' }));
  await loadCases();
  const caseId = new URL(location.href).searchParams.get('case');
  if (caseId && state.cases.some(({ id }) => id === caseId)) {
    setCurrent((await api(casePath(caseId))).case);
  } else if (caseId) setCurrent(null);
}, 'Loading operations workspace…');
