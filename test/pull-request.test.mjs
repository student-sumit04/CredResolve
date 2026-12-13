import { test } from 'node:test';
import assert from 'node:assert/strict';
import { githubPublisher } from '../src/pull-request.mjs';

test('publishes a passing isolated rule change to a draft branch and reuses it on retry', async () => {
  let draft;
  let ruleCommit;
  let branch;
  const respond = (data, status = 200) => Response.json(data, { status });
  const fake = async (url, options) => {
    const route = new URL(url);
    const body = options.body ? JSON.parse(options.body) : {};
    assert.equal(route.hostname, 'api.github.com');
    assert.ok(route.pathname.startsWith('/repos/training/synthetic'));
    const path = route.pathname.replace('/repos/training/synthetic', '');
    if (path === '/pulls' && options.method === 'GET') return respond(draft ? [draft] : []);
    if (path === '/git/ref/heads/main') return respond({ object: { sha: 'base-sha' } });
    if (path === '/git/ref/heads/credresolve-case-123') return branch ? respond(branch) : respond({}, 404);
    if (path === '/git/refs') {
      assert.equal(body.ref, 'refs/heads/credresolve-case-123');
      assert.equal(body.sha, 'base-sha');
      branch = { object: { sha: body.sha } };
      return respond(branch, 201);
    }
    if (path === '/sandbox/collections.rules.json') assert.fail('Use the GitHub contents API');
    if (path === '/contents/sandbox/collections.rules.json' && options.method === 'GET') {
      return respond({ sha: 'old-blob', content: Buffer.from('{"statusFilter":"all","groupBy":"event"}').toString('base64') });
    }
    if (path === '/contents/sandbox/collections.rules.json' && options.method === 'PUT') {
      assert.equal(body.branch, 'credresolve-case-123');
      assert.equal(body.sha, 'old-blob');
      ruleCommit = JSON.parse(Buffer.from(body.content, 'base64'));
      return respond({ commit: { sha: 'rule-sha' } });
    }
    if (path === '/pulls' && options.method === 'POST') {
      assert.equal(body.base, 'main');
      assert.equal(body.head, 'credresolve-case-123');
      assert.equal(body.draft, true);
      draft = { number: 41, draft: true, html_url: 'https://github.com/training/synthetic/pull/41' };
      return respond(draft, 201);
    }
    assert.fail('Unexpected request ' + options.method + ' ' + path);
  };
  const publish = githubPublisher({ repository: 'training/synthetic', token: 'mock-token', fetcher: fake });
  const review = { status: 'ready', rules: { statusFilter: 'success', groupBy: 'payment' },
    tests: [{ name: 'Unique payment total', passed: true }] };
  await assert.rejects(() => publish('case-123', { ...review, status: 'failed' }), /passing/i);
  const first = await publish('case-123', review);
  assert.deepEqual(ruleCommit, review.rules);
  assert.equal(first.url, draft.html_url);
  assert.deepEqual(await publish('case-123', review), first);
});
