import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';

export const actors = [
  { id: 'requester', name: 'Asha Rao', role: 'requester', tenant: 'northstar' },
  { id: 'stakeholder', name: 'Mira Singh', role: 'stakeholder', tenant: 'northstar' },
  { id: 'sponsor', name: 'Dev Shah', role: 'stakeholder', tenant: 'northstar' },
  { id: 'engineer', name: 'Ishan Patel', role: 'engineer', tenant: 'northstar' },
  { id: 'observer', name: 'Other workspace', role: 'requester', tenant: 'other' }
];

export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function requireCondition(condition, status, message) {
  if (!condition) throw new AppError(status, message);
}

export function boundedText(value, max = 2200) {
  requireCondition(typeof value === 'string' && value.trim() && value.length <= max,
    400, 'Provide text within the allowed length.');
  return value.trim();
}

export function event(item, actor, type, summary, details = {}) {
  item.events.push({ id: randomUUID(), at: new Date().toISOString(), actor, type, summary, details });
}

function validateFixture(input = {}) {
  const fields = ['policyHour', 'configurationHour', 'conflictPolicy', 'missingPaymentId', 'forceIncomplete'];
  requireCondition(input && typeof input === 'object' && !Array.isArray(input) &&
    Object.keys(input).every(key => fields.includes(key)), 400, 'Unknown sandbox setting.');
  const fixture = { policyHour: 19, configurationHour: 19, ...input };
  requireCondition([19, 20, null].includes(fixture.policyHour) &&
    [19, 20].includes(fixture.configurationHour) &&
    fields.slice(2).every(key => !(key in input) || typeof input[key] === 'boolean'),
  400, 'Invalid sandbox setting.');
  return fixture;
}

export function createStore(path) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS cases (
      id TEXT PRIMARY KEY, tenant TEXT NOT NULL, revision INTEGER NOT NULL,
      updated_at TEXT NOT NULL, body TEXT NOT NULL
    );`);
  const insert = db.prepare('INSERT INTO cases VALUES (?, ?, ?, ?, ?)');
  const get = db.prepare('SELECT body FROM cases WHERE id = ? AND tenant = ?');
  const list = db.prepare('SELECT body FROM cases WHERE tenant = ? ORDER BY updated_at DESC LIMIT 100');
  const update = db.prepare('UPDATE cases SET body=?, updated_at=?, revision=? WHERE id=? AND tenant=? AND revision=?');

  return {
    create(actor, text, input) {
      requireCondition(actor.role === 'requester', 403, 'Switch to a requester to open a case.');
      const title = boundedText(text).replace(/\s+/g, ' ').slice(0, 100);
      const timestamp = new Date().toISOString();
      const item = {
        id: randomUUID(), tenant: actor.tenant, revision: 0, title,
        intake: text.trim(), requesterId: actor.id, status: 'open', classification: null,
        reason: '', evidenceIds: [], owner: actor.id, fixture: validateFixture(input),
        createdAt: timestamp, updatedAt: timestamp, nextAction: 'Start triage.',
        messages: [], events: [], evidence: [], prd: null, prdHistory: [], tickets: [],
        review: null, reviewHistory: [], repairCycle: 0, requests: {}, modelCalls: 0
      };
      event(item, actor.id, 'case_opened', 'Requester opened a case.');
      insert.run(item.id, item.tenant, 0, timestamp, JSON.stringify(item));
      return item;
    },
    get(actor, id) {
      const row = get.get(id, actor.tenant);
      requireCondition(row, 404, 'Case not found.');
      return JSON.parse(row.body);
    },
    list(actor) { return list.all(actor.tenant).map(row => JSON.parse(row.body)); },
    save(item) {
      const previous = item.revision;
      item.revision += 1;
      item.updatedAt = new Date().toISOString();
      const result = update.run(JSON.stringify(item), item.updatedAt, item.revision, item.id, item.tenant, previous);
      requireCondition(result.changes === 1, 409, 'This case changed. Reload and try again.');
      return item;
    },
    close() { db.close(); }
  };
}
