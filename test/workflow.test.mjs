import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.mjs';

test('a rejected model action cannot change workflow state or invent evidence', async (t) => {
  const app = createApp({ dbPath: ':memory:', decide: async () => ({
    kind: 'decide', classification: 'operational', reason: 'Unsupported conclusion',
    evidenceIds: ['invented'], outcome: 'verify'
  }) });
  t.after(() => app.close());
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const post = (path, body, cookie) => fetch(base + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie ?? '' },
    body: JSON.stringify(body)
  });
  const login = await post('/api/session', { actorId: 'requester' });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const created = await post('/api/cases', { text: 'An unexpected denial' }, cookie);
  const { case: initial } = await created.json();
  const response = await post('/api/cases/' + initial.id + '/turn', { text: 'An unexpected denial' }, cookie);
  assert.equal(response.status, 200);
  const { case: result } = await response.json();
  assert.equal(result.classification, null);
  assert.equal(result.status, 'waiting_for_input');
  assert.equal(result.evidence.length, 0);
  assert.ok(result.events.some(event => event.type === 'model_rejected'));
});
