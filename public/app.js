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
  { number: '01', name: 'Dashboard numbers', detail: 'Reconcile dashboard totals with the payments ledger.', text: 'The collection dashboard is showing incorrect numbers.' },
  { number: '02', name: 'Agent productivity', detail: 'Turn a broad request into a measurable product requirement.', text: 'We need AI to improve agent productivity.' },
  { number: '03', name: '7 PM calling restriction', detail: 'Compare dialer settings with the calling policy.', text: 'The system is not allowing agents to call customers after 7 PM. Please fix this.' },
  { number: '04', name: 'Stakeholder conflict', detail: 'Resolve competing requirements in an existing PRD.', text: 'I want after-call notes submitted automatically without agent review.' },
  { number: '05', name: 'Failed autonomous fix', detail: 'See how a failed patch reaches engineering.', text: 'The collection dashboard is showing incorrect numbers.', missingPaymentId: true, forceIncomplete: true },
];
const initialFixture = { policyHour: 19, configurationHour: 19, conflictPolicy: false, missingPaymentId: false, forceIncomplete: false };
const state = { actors: [], actor: null, cases: [], current: null, fixture: { ...initialFixture }, busy: false, filter: 'all', view: 'overview', pending: null, pullRequestTarget: null };

const paths = {
  panel: 'M5 3.5h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2ZM9 4v16',
  plus: 'M5 12h14M12 5v14',
  close: 'm6 6 12 12M6 18 18 6',
  right: 'm9 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  diagonal: 'M6 18 18 6M6 6h12v12',
  search: 'M17 10.5A6.5 6.5 0 1 1 4 10.5a6.5 6.5 0 0 1 13 0ZM15 15l5.5 5.5',
  inbox: 'M3 12 6 4h12l3 8v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 12h5l2 3h4l2-3h5',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
  check: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Zm-13 0 3 3 5-6',
  grid: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  settings: 'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Zm7 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z',
  book: 'M12 6C9 4 6 4 2 4v14c4 0 7 0 10 2 3-2 6-2 10-2V4c-4 0-7 0-10 2Zm0 0v14',
  shield: 'M12 2c3 2 6 3 8 3v6q0 7-8 11-8-4-8-11V5q3 0 8-3ZM8.5 12l2.5 2.5 4.5-5',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2M12 20v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5',
  moon: 'M20.7 14A9 9 0 0 1 10 3.3 9 9 0 1 0 20.7 14Z',
  chart: 'M3 3v16a2 2 0 0 0 2 2h16M8 16v-5m5 5V5m5 11V8',
  trend: 'm3 17 6-6 4 4 8-9m-6 0h6v6',
  phone: 'M7 3H4a2 2 0 0 0-2 2 19 19 0 0 0 17 17 2 2 0 0 0 2-2v-3l-5-2-2 2a16 16 0 0 1-7-7l2-2Zm10 8V5m-3 3h6',
  users: 'M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 20v-1c0-2 2-4 4-4h6c2 0 4 2 4 4v1m1-16a4 4 0 0 1 0 8m2 3c2 .5 3 2 3 4v1',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM4 21v-1c0-3 3-5 6-5h4c3 0 6 2 6 5v1',
  file: 'M14 2H5v20h14V7Zm0 0v6h5M9 12h6m-6 4h4',
};

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}

document.querySelectorAll('[data-icon]').forEach(node => node.append(icon(node.dataset.icon)));
const mac = /Mac|iPhone|iPad/.test(navigator.platform);
$('new-shortcut').textContent = mac ? '⌥ N' : 'Alt N';
$('send-hint').textContent = mac ? '⌘ ↵' : 'Ctrl ↵';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function initials(name) {
  return name.split(/\s+/).slice(0, 2).map(part => part[0]).join('');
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
  $('inspector').setAttribute('aria-busy', String(busy));
}

async function work(fn, progress = '') {
  if (state.busy) return;
  state.busy = true;
  notice(progress);
  syncControls();
  const start = Date.now();
  const timer = setInterval(() => {
    if (progress) $('notice').dataset.elapsed = Math.floor((Date.now() - start) / 1000) + 's';
  }, 1000);
  let failure;
  try {
    await fn();
  } catch (error) {
    failure = error.message;
  } finally {
    clearInterval(timer);
    delete $('notice').dataset.elapsed;
    state.pending = null;
    state.busy = false;
    syncControls();
    render();
  }
  if (failure) {
    setDetails(false);
    notice(failure, true);
  }
  if (!failure && $('notice').textContent === progress) notice('');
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
  $('profile-avatar').textContent = initials(state.actor?.name || '');
  $('profile-name').textContent = state.actor?.name || '';
  $('profile-role').textContent = displayLabel(state.actor?.role);
  select.title = 'Switch demo identity';
}

async function loadCases() {
  const { cases } = await api('/api/cases');
  state.cases = cases;
}

function setCurrent(current) {
  if (state.current?.id !== current?.id) {
    state.view = 'overview';
    setDetails(false);
    $('case-panel').scrollTop = 0;
  }
  state.current = current;
  const nextUrl = new URL(location.href);
  if (current) nextUrl.searchParams.set('case', current.id);
  else nextUrl.searchParams.delete('case');
  history.replaceState(null, '', nextUrl);
}

async function openCase(id) {
  closeInbox();
  const opened = await work(async () => {
    const { case: selected } = await api(casePath(id));
    $('message').value = '';
    setCurrent(selected);
  }, 'Loading case…');
  $('case-panel').focus({ preventScroll: true });
  return opened;
}

function resetInbox() {
  $('query').value = '';
  state.filter = 'all';
  $('case-list').scrollTop = 0;
}

function startNewCase() {
  if (state.busy) return;
  closeInbox();
  resetInbox();
  setCurrent(null);
  state.fixture = { ...initialFixture };
  $('message').value = '';
  notice('');
  render();
  $('message').focus();
}

function shortTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return '';
  const today = date.toDateString() === new Date().toDateString();
  return date.toLocaleString(undefined, today ? { hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short' });
}

function renderCaseList() {
  const pending = new Set(['open', 'waiting_for_input', 'needs_review', 'escalated', 'awaiting_approval', 'conflicted', 'approved', 'verification', 'reopened']);
  const query = $('query').value.trim().toLowerCase();
  const lists = {
    all: state.cases,
    pending: state.cases.filter(item => pending.has(item.status)),
    closed: state.cases.filter(item => item.status === 'closed'),
  };
  for (const [key, cases] of Object.entries(lists)) {
    const control = $('show-' + key);
    control.setAttribute('aria-pressed', String(state.filter === key));
    control.querySelector('.count').textContent = cases.length;
  }
  const list = lists[state.filter].filter(item => [item.title, item.id, actorName(item.owner),
    statusLabels[item.status], classificationLabels[item.classification]].join(' ').toLowerCase().includes(query));
  $('list-title').textContent = query ? 'Search results' :
    { all: 'Recent cases', pending: 'Needs action', closed: 'Closed cases' }[state.filter];
  const empty = el('div', 'list-empty');
  empty.append(icon(query ? 'search' : 'inbox'), el('strong', '', query ? 'No matches' :
    { all: 'No cases yet', pending: 'All caught up', closed: 'No closed cases' }[state.filter]),
  el('p', '', query ? 'Try a different title or case ID.' : state.filter === 'all'
    ? 'Start an investigation to see it here.' : 'Check All cases to see the full inbox.'));
  $('case-list').replaceChildren(...(list.length ? list.map((item) => {
    const row = button('', () => openCase(item.id), 'case-item');
    row.setAttribute('aria-current', String(item.id === state.current?.id));
    row.title = item.title + ' · ' + item.id.slice(0, 8);
    const meta = el('span', 'case-item-meta');
    meta.append(statusPill(item.status), el('span', '', shortTime(item.updatedAt)));
    row.append(el('span', 'case-item-title', item.title || item.id), meta);
    return row;
  }) : [empty]));
}

const exampleIcons = ['chart', 'trend', 'phone', 'users', 'code'];
const steps = [
  'Report the mismatch as Asha. When asked, give North, 2026-12-12 and the payments ledger. Compare the totals in Evidence. Switch to Ishan for patch review.',
  'As Asha, explain that operations agents spend 10 minutes on after-call notes. Set a 5-minute target and require manual review before submission.',
  'Report a denied call on 2026-12-12 at 19:15 Asia/Kolkata. For a second case, move just the policy to 20:00 in Sandbox settings. Compare the decisions.',
  'Open the PRD from scenario 02. Send the conflicting requirement as Dev, then switch to Mira to resolve it and approve the new version.',
  'Use the same North team, 2026-12-12 and payments ledger as scenario 01. Inspect the failed tests and engineering handoff.',
];

function infoDialog(title, description) {
  const dialog = el('dialog', 'dialog');
  const heading = el('div', 'section-heading');
  const name = el('h2', '', title);
  name.id = 'info-title';
  dialog.setAttribute('aria-labelledby', name.id);
  const close = button('', () => dialog.close(), 'icon-button');
  close.append(icon('close'));
  close.setAttribute('aria-label', 'Close dialog');
  heading.append(name, close);
  dialog.append(heading, el('p', 'muted', description));
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  return dialog;
}

function openGuide() {
  closeInbox();
  const guide = infoDialog('Demo guide', 'Use synthetic details only. Switch roles from the profile menu in the top bar.');
  examples.forEach((example, i) => {
    const section = el('section', 'guide-step');
    section.append(el('h3', '', example.number + '  ·  ' + example.name), el('p', 'muted', steps[i]));
    guide.append(section);
  });
  guide.showModal();
}

function chooseProductCase() {
  const dialog = infoDialog('Choose a product case', steps[3]);
  const cases = state.cases.filter(item => item.prdVersion && item.status !== 'closed');
  for (const item of cases) {
    const entry = button('', async () => {
      dialog.close();
      if (await openCase(item.id)) pickExample(examples[3]);
    }, 'product-option');
    entry.append(icon('file'), el('span', '', item.title), pill('v' + item.prdVersion + ' · ' + item.id.slice(0, 8)), icon('right'));
    dialog.append(entry);
  }
  if (!cases.length) dialog.append(el('p', 'empty-product', 'There are no open PRDs yet. Create one with the productivity scenario first.'));
  dialog.append(button('Start scenario 02', () => {
    dialog.close();
    pickExample(examples[1]);
  }, 'secondary'));
  dialog.showModal();
}

function pickExample(example) {
  if (state.busy) return;
  $('scenario-dialog').close();
  if (example.number === '04') {
    if (!state.current?.prd || state.current.status === 'closed') return chooseProductCase();
    notice('');
    if (state.actor?.id !== 'sponsor') {
      notice('Send the new requirement as the second stakeholder.');
      $('notice').append(button('Switch to Dev Shah', () => switchIdentity('sponsor')));
    }
  } else {
    resetInbox();
    setCurrent(null);
    state.fixture.missingPaymentId = Boolean(example.missingPaymentId);
    state.fixture.forceIncomplete = Boolean(example.forceIncomplete);
    notice(example.forceIncomplete ? 'The first sandbox patch will be incomplete. The validation data also has a missing payment ID.' : '');
    render();
  }
  setDetails(false);
  $('message').value = example.text;
  $('message').focus();
}

function renderDemoControls() {
  const controls = examples.map((example, index) => {
    const item = button('', () => pickExample(example), 'demo-button');
    const code = el('span', 'demo-code', example.number);
    code.setAttribute('aria-hidden', 'true');
    const tile = el('span', 'tile');
    tile.append(icon(exampleIcons[index]));
    const name = el('strong', '', example.name);
    name.dataset.number = example.number;
    item.append(code, tile, name, el('span', 'example-detail', example.detail), icon('diagonal'));
    return item;
  });
  $('demo-controls').replaceChildren(...controls);
  updateSettingsCount();
}

function updateSettingsCount() {
  const count = Object.keys(initialFixture).filter(key => initialFixture[key] !== state.fixture[key]).length;
  const badge = $('settings').querySelector('.count');
  badge.hidden = count === 0;
  badge.textContent = count;
}

function renderSettings() {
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
  $('fixture-options').replaceChildren(...fixtureOptions);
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

function renderMessage(message) {
  const name = actorName(message.actor) || 'Participant';
  const actorId = typeof message.actor === 'object' ? message.actor.id : message.actor;
  const agent = ['agent', 'assistant', 'system', 'resolve'].includes(actorId);
  const row = el('article', 'message' + (agent ? ' agent' : ''));
  const avatar = el('div', 'avatar', agent ? '' : initials(name));
  avatar.setAttribute('aria-hidden', 'true');
  const body = el('div', 'message-body');
  const meta = el('div', 'message-meta');
  meta.append(el('strong', '', name), timestamp(message.at));
  body.append(meta, el('p', 'message-text', message.text));
  row.append(avatar, body);
  return row;
}

function renderConversation(current) {
  const panel = $('case-panel');
  const intake = !current;
  panel.classList.toggle('intake-panel', intake);
  panel.classList.toggle('active-case', !intake);
  const closed = current?.status === 'closed';
  const canWrite = intake ? state.actor?.role === 'requester' : !closed;
  $('message').readOnly = !canWrite;
  $('send').disabled = !canWrite || state.busy;
  $('composer').hidden = closed;
  $('closed').hidden = !closed;
  $('settings').hidden = !intake;
  $('case-examples').hidden = intake;
  $('show-details').hidden = intake;
  $('open-scenarios').hidden = intake;
  $('settings-shortcut').hidden = intake;
  $('conversation').hidden = intake;
  $('intake-examples').hidden = !intake;
  const parent = intake ? $('intake-examples') : $('scenario-dialog');
  if (parent !== $('scenarios').parentElement) parent.append($('scenarios'));
  $('send').replaceChildren(document.createTextNode(intake ? 'Start investigation' : 'Send update'), icon('arrow'));
  if (intake) {
    document.title = 'New case · Resolve';
    $('crumb').textContent = 'New case';
    const hour = new Date().getHours();
    const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const first = state.actor?.id === 'observer' ? '' : state.actor?.name.split(' ')[0];
    $('case-meta').replaceChildren(icon(hour >= 18 || hour < 6 ? 'moon' : 'sun'),
      document.createTextNode(first ? greeting + ', ' + first : 'Operations workspace'));
    $('case-title').textContent = 'What needs resolving?';
    $('case-description').replaceChildren();
    if (canWrite) {
      $('case-description').textContent = 'Report an issue or request a change. Resolve will investigate and suggest next steps.';
    } else {
      $('case-description').append('Only requesters can open cases. ',
        button('Switch to Asha Rao', () => switchIdentity('requester'), 'link-button'));
    }
    $('conversation').replaceChildren();
    $('message-label').textContent = 'Problem description';
    $('message').placeholder = 'Describe what happened, who’s affected, or what you’d like to change…';
    return;
  }
  const ref = 'Case ' + String(current.id).slice(0, 8).toUpperCase();
  $('crumb').textContent = ref;
  document.title = ref + ' · Resolve';
  $('case-meta').replaceChildren(statusPill(current.status));
  if (current.owner) {
    const owner = el('span', 'owner');
    owner.append(icon('user'), document.createTextNode(actorName(current.owner)));
    owner.title = 'Current owner';
    $('case-meta').append(owner);
  }
  $('case-title').textContent = current.title || 'Operations case';
  $('case-description').textContent = '';
  const conversation = $('conversation');
  conversation.replaceChildren(...current.messages.map(renderMessage));
  if (state.pending) conversation.append(renderMessage(state.pending));
  $('message-label').textContent = 'Add context';
  $('message').placeholder = 'Reply or add more context…';
  requestAnimationFrame(() => { conversation.scrollTop = conversation.scrollHeight; });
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
  node.append(pill(classificationLabels[current.classification] || 'Unclassified', 'info'));
  if (current.reason) node.append(el('p', 'reason', current.reason));
  const cited = current.evidence.find(item => current.evidenceIds.includes(item.id) &&
    (item.data?.reconciliation || item.data?.configuration));
  if (cited) node.append(renderEvidenceFacts(cited.data));
  if (current.nextAction) {
    const next = el('div', 'next-action');
    next.append(el('h4', '', current.status === 'closed' ? 'Outcome' : 'Next step'), artifact(current.nextAction));
    if (current.owner && current.owner !== state.actor?.id && state.actors.some(a => a.id === current.owner)) {
      next.append(button('Switch to ' + actorName(current.owner), () => switchIdentity(current.owner), 'link-button'));
    }
    node.append(next);
  }
  const interrupted = current.events?.at(-1)?.type === 'run_stopped' &&
    ['timeout', 'adapter_error', 'rejected', 'budget_reached'].includes(current.events.at(-1).details?.status);
  if (interrupted) {
    const lastRun = current.events.at(-1).details.status;
    const message = {
      timeout: 'The model timed out.',
      adapter_error: 'The model did not return a usable reply.',
      rejected: 'The last model action failed validation.',
      budget_reached: 'The investigation reached its step or time limit.',
    }[lastRun];
    const explanation = el('p', 'interrupted', message + ' The case history is saved in Activity.');
    node.append(explanation);
  }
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
        showView('evidence');
        record.open = true;
        record.scrollIntoView({ block: 'nearest' });
        record.querySelector('summary').focus();
      });
      if (!sources.childElementCount) sources.append(el('span', 'muted', 'Sources'));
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
    state.view = action.type === 'follow_up' ? 'activity' : 'overview';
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
  if (state.actor?.id === 'sponsor' && !unresolved.length && current.status !== 'closed') {
    node.append(button('Load conflict scenario', () => pickExample(examples[3]), 'secondary'));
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
      const { choice, actor, rationale } = conflict.resolution;
      item.append(el('h4', '', 'Recorded resolution'), el('p', 'muted',
        actorName(actor) + (choice === 'keep' ? ' kept the prior agreement.' : ' accepted the proposal.')), artifact(rationale));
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

function renderDiff(value) {
  const source = el('pre', 'diff');
  for (const line of value.split('\n')) {
    const kind = line.startsWith('+++') || line.startsWith('---') || line.startsWith('@@') ? 'file' :
      line.startsWith('+') ? 'added' : line.startsWith('-') ? 'removed' : '';
    source.append(el('span', kind, line + '\n'));
  }
  return source;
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
      field === 'diff' && typeof review.diff === 'string' ? renderDiff(review.diff) : artifact(review[field]);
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
    if (review.diff) row.append(renderDiff(review.diff));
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
    if (ticket.dependsOn?.length) block.append(el('p', 'muted', 'Depends on · ' + ticket.dependsOn.map(id =>
      current.tickets.find(other => other.id === id)?.title || id).join(', ')));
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

function showView(view) {
  state.view = view;
  for (const key of ['overview', 'evidence', 'activity']) {
    $(key).hidden = view !== key;
    $(key + '-tab').setAttribute('aria-pressed', String(view === key));
  }
  $('inspection-content').scrollTop = 0;
}

function renderInspector(current) {
  $('inspector').hidden = !current;
  if (!current) {
    for (const key of ['overview', 'evidence', 'activity']) $(key).replaceChildren();
    return;
  }
  const cards = [renderDecision(current)];
  if (current.status === 'verification' && state.actor?.id === current.requesterId) cards.push(renderVerification());
  if (current.prd) cards.push(renderPRD(current));
  if (current.review) cards.push(renderReview(current));
  if (current.reviewHistory?.length) cards.push(renderReviewHistory(current.reviewHistory));
  if (current.tickets?.length) cards.push(renderTickets(current));
  if (current.status !== 'closed') {
    const controls = el('div', 'card-controls');
    controls.append(button('Check for follow-up', () => caseAction({ type: 'follow_up' })));
    cards.push(controls);
  }
  $('overview').replaceChildren(...cards);
  $('evidence-tab').querySelector('.count').textContent = current.evidence.length;
  $('evidence').replaceChildren(current.evidence.length ? renderEvidence(current.evidence) :
    el('p', 'muted', 'No source records yet. Evidence will appear here as the investigation progresses.'));
  $('activity').replaceChildren(renderTimeline(current.events));
  showView(state.view);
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
    state.pending = { text, actor: state.actor.id, at: new Date().toISOString() };
    const ok = await work(async () => {
      state.view = 'overview';
      if (id) {
        $('message').value = '';
        renderConversation(state.current);
      }
      if (!id) {
        const created = await api('/api/cases', { text, fixture: state.fixture });
        id = created.case.id;
        setCurrent(created.case);
        $('message').value = '';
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
      $('message').value = text;
      notice($('notice').textContent || 'The investigation was interrupted.', true, send);
    }
  }
  send();
}

$('new-case').addEventListener('click', startNewCase);
for (const filter of ['all', 'pending', 'closed']) {
  $('show-' + filter).addEventListener('click', () => {
    state.filter = filter;
    renderCaseList();
    $('case-list').scrollTop = 0;
  });
}
$('query').addEventListener('input', renderCaseList);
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

async function switchIdentity(actorId) {
  if (state.busy) return;
  state.view = 'overview';
  const previous = state.actor?.id;
  const ok = await work(async () => {
    renderIdentity(await api('/api/session', { actorId }));
    if (actorId === 'observer' || previous === 'observer') {
      $('message').value = '';
      state.cases = [];
      state.fixture = { ...initialFixture };
      resetInbox();
      setCurrent(null);
    }
    await loadCases();
    if (state.current && !state.cases.some(({ id }) => id === state.current.id)) {
      setCurrent(null);
      $('message').value = '';
    } else if (state.current) {
      setCurrent((await api(casePath(state.current.id))).case);
    }
  }, 'Switching demo identity…');
  if (!ok && previous) $('role').value = previous;
}

const drawer = matchMedia('(max-width: 1040px)');
const singlePane = matchMedia('(max-width: 780px)');
function setInbox(open) {
  const overlay = drawer.matches && open;
  document.body.classList.toggle('drawer-open', overlay);
  document.body.classList.toggle('collapsed', !open);
  $('toggle-inbox').setAttribute('aria-expanded', String(open));
  $('inbox').inert = !open;
  document.querySelector('.topbar').inert = overlay;
  document.querySelector('.workspace').inert = overlay;
  if (overlay) $('close-inbox').focus();
}

function closeInbox() {
  if (drawer.matches) setInbox(false);
}

function setDetails(open) {
  const show = open && singlePane.matches;
  document.body.classList.toggle('show-inspector', show);
  $('show-details').setAttribute('aria-expanded', String(show));
  if (show) {
    $('views').after($('notice'));
    $('inspector-title').focus({ preventScroll: true });
  } else {
    $('case-panel').querySelector('.case-heading').after($('notice'));
  }
}

function openScenarios() {
  closeInbox();
  $('scenario-dialog').showModal();
}

function openSettings() {
  closeInbox();
  renderSettings();
  $('settings-dialog').showModal();
}

$('settings').addEventListener('click', openSettings);
$('settings-shortcut').addEventListener('click', openSettings);
$('settings-dialog').querySelector('.icon-button').addEventListener('click', () => $('settings-dialog').close());
$('settings-dialog').addEventListener('close', () => {
  updateSettingsCount();
  if (!state.current && !$('notice').classList.contains('error')) notice('');
});
$('reset-settings').addEventListener('click', () => {
  state.fixture = { ...initialFixture };
  renderSettings();
});
$('save-settings').addEventListener('click', () => $('settings-dialog').close());
$('guide').addEventListener('click', openGuide);
$('open-scenarios').addEventListener('click', openScenarios);
$('case-examples').addEventListener('click', openScenarios);
$('close-scenarios').addEventListener('click', () => $('scenario-dialog').close());
$('role').addEventListener('change', event => switchIdentity(event.target.value));
$('toggle-inbox').addEventListener('click', () => setInbox($('inbox').inert));
$('close-inbox').addEventListener('click', closeInbox);
$('scrim').addEventListener('click', closeInbox);
$('show-details').addEventListener('click', () => setDetails(true));
$('hide-details').addEventListener('click', () => {
  setDetails(false);
  $('show-details').focus();
});
for (const view of ['overview', 'evidence', 'activity']) {
  $(view + '-tab').addEventListener('click', () => showView(view));
}

drawer.addEventListener('change', () => setInbox(!drawer.matches));
singlePane.addEventListener('change', () => setDetails(false));
setInbox(!drawer.matches);
document.addEventListener('keydown', event => {
  if (state.busy || event.defaultPrevented || document.querySelector('dialog[open]')) return;
  if (event.key === 'Escape') {
    if (document.body.classList.contains('drawer-open')) {
      closeInbox();
      $('toggle-inbox').focus();
    } else if (document.body.classList.contains('show-inspector')) $('hide-details').click();
    return;
  }
  if (event.target.closest('input,textarea,select') || event.ctrlKey || event.metaKey) return;
  if (event.key === '/') {
    event.preventDefault();
    setInbox(true);
    $('query').focus();
  } else if (event.altKey && event.code === 'KeyN') {
    event.preventDefault();
    startNewCase();
  }
});

await work(async () => {
  const session = await api('/api/session');
  renderIdentity(session.actor ? session : await api('/api/session', { actorId: 'requester' }));
  await loadCases();
  const caseId = new URL(location.href).searchParams.get('case');
  if (caseId && state.cases.some(({ id }) => id === caseId)) {
    setCurrent((await api(casePath(caseId))).case);
  } else if (caseId) setCurrent(null);
}, 'Loading operations workspace…');
