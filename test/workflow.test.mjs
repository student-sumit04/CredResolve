import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/server.mjs';

test('an unconfigured CLI launch serves the live Codex provider', { timeout: 10_000 }, async (t) => {
  const env = { ...process.env, RESOLVE_DB: ':memory:', PORT: '0' };
  delete env.RESOLVE_MODE;
  const entry = fileURLToPath(new URL('../src/server.mjs', import.meta.url));
  const child = spawn(process.execPath, [entry], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = once(child, 'exit');
  const logs = createInterface({ input: child.stdout });
  t.after(async () => {
    logs.close();
    child.kill();
    await exited;
  });
  const [banner] = await Promise.race([
    once(logs, 'line', { signal: t.signal }),
    exited.then(([code]) => { throw new Error('App exited before startup with code ' + code); })
  ]);
  const url = banner.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
  assert.ok(url, 'Expected a local server URL in the startup banner.');
  const response = await fetch(url + '/api/session', { signal: t.signal });
  assert.equal((await response.json()).mode, 'codex');
});

test('a rejected model action cannot change workflow state or invent evidence', async (t) => {
  const app = createApp({ dbPath: ':memory:', mode: 'offline', decide: async () => ({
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
