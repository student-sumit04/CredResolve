import { AppError, requireCondition as check } from './store.mjs';
import { LIVE_RULES, sandboxTool } from './sandbox.mjs';

const rulePath = '/contents/sandbox/collections.rules.json';

function sameRules(first, second) {
  return first && second && first.groupBy === second.groupBy && first.statusFilter === second.statusFilter &&
    Object.keys(first).length === 2;
}

export function githubPublisher({ repository, base = 'main', token, fetcher = fetch }) {
  check(/^[\w.-]+\/[\w.-]+$/.test(repository) && /^[\w.-]+$/.test(base) && token, 400,
    'Configure a dedicated GitHub sandbox repository, a simple base branch and a scoped token.');
  const [owner] = repository.split('/');
  const root = 'https://api.github.com/repos/' + repository;

  return async function publish(caseId, review) {
    check(/^[a-z0-9-]{1,50}$/.test(caseId) && review.status === 'ready' &&
      review.tests?.length && review.tests.every(test => test.passed), 409, 'Only a passing review may be published.');
    const verified = sandboxTool('candidate', review.rules);
    check(verified.data.passed && !sameRules(review.rules, LIVE_RULES), 409, 'This patch no longer applies to the sample rules.');
    const signal = AbortSignal.timeout(18_000);
    const branch = 'credresolve-' + caseId;
    async function call(method, path, body, allow = []) {
      let response;
      try {
        response = await fetcher(root + path, { method, redirect: 'error', signal,
          headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token,
            'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
          body: body ? JSON.stringify(body) : undefined });
      } catch {
        throw new AppError(502, 'GitHub did not respond. Retry to reconcile the same review branch.');
      }
      if (allow.includes(response.status)) return null;
      check(response.ok, 502, 'GitHub rejected the draft review request (' + response.status + ').');
      return response.json();
    }
    function reference(pr) {
      const prefix = 'https://github.com/' + repository + '/pull/';
      check(pr?.html_url === prefix + pr?.number && Number.isInteger(pr?.number) && pr.draft === true, 502,
        'GitHub returned an unexpected pull request reference.');
      return { url: pr.html_url, number: pr.number, draft: pr.draft };
    }
    const pullsPath = '/pulls?' + new URLSearchParams({ head: owner + ':' + branch, base, state: 'open' });
    const existing = await call('GET', pullsPath);
    if (existing.length) return reference(existing[0]);
    const baseRules = await call('GET', rulePath + '?ref=' + encodeURIComponent(base));
    const unpack = result => JSON.parse(Buffer.from(result.content, 'base64').toString());
    check(sameRules(unpack(baseRules), LIVE_RULES), 409, 'The configured repository does not have the expected sandbox base rules.');
    const head = await call('GET', '/git/ref/heads/' + branch, undefined, [404]);
    if (!head) {
      const parent = await call('GET', '/git/ref/heads/' + base);
      await call('POST', '/git/refs', { ref: 'refs/heads/' + branch, sha: parent.object.sha }, [422]);
    }
    const current = await call('GET', rulePath + '?ref=' + branch);
    if (!sameRules(unpack(current), review.rules)) {
      check(sameRules(unpack(current), LIVE_RULES), 409, 'The review branch contains a conflicting rule change.');
      await call('PUT', rulePath, {
        message: 'Fix synthetic collections aggregation',
        branch, sha: current.sha,
        content: Buffer.from(JSON.stringify(review.rules, null, 2) + '\n').toString('base64')
      });
    }
    const pr = await call('POST', '/pulls', {
      title: 'Fix synthetic collections aggregation', base, head: branch, draft: true,
      body: 'Updates the sample aggregation rules to exclude failed events and deduplicate confirmed payment IDs. Sandbox checks passed for retries, equal-value payments, failed events and missing identities. Human review is required.'
    }, [422]);
    return reference(pr ?? (await call('GET', pullsPath))[0]);
  };
}
