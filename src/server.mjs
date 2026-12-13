import { createServer } from 'node:http';
import { randomUUID, createHash } from 'node:crypto';
import { readFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { actors, AppError, boundedText, createStore, event, requireCondition as check } from './store.mjs';
import { humanAction } from './workflow.mjs';
import { decisionProvider } from './reasoner.mjs';
import { runTurn } from './agent.mjs';
import { sandboxTool } from './sandbox.mjs';
import { githubPublisher } from './pull-request.mjs';
import { reviewScopeMatches } from './case-facts.mjs';

const staticFiles = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/resolve.svg': ['resolve.svg', 'image/svg+xml'],
  '/coast.svg': ['coast.svg', 'image/svg+xml'],
  '/style.css': ['style.css', 'text/css; charset=utf-8']
};
const actorList = actors.map(({ id, name, role }) => ({ id, name, role }));

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

async function requestBody(request) {
  check(request.headers['content-type']?.split(';')[0].trim() === 'application/json', 415, 'Expected JSON.');
  let total = 0;
  let tooLarge = false;
  const chunks = [];
  for await (const chunk of request) {
    total += chunk.length;
    if (total > 16_384) tooLarge = true;
    else chunks.push(chunk);
  }
  check(!tooLarge, 413, 'Request is too large.');
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString());
    check(data && typeof data === 'object' && !Array.isArray(data), 400, 'Expected a JSON object.');
    return data;
  } catch {
    throw new AppError(400, 'Invalid JSON object.');
  }
}

function visible(item) {
  const { requests, tenant, ...data } = item;
  return data;
}

const fingerprint = input => createHash('sha256').update(JSON.stringify(input)).digest('hex');

export function createApp(options = {}) {
  const mode = options.mode || process.env.RESOLVE_MODE || 'codex';
  check(['offline', 'openai', 'codex'].includes(mode), 400, 'Unknown decision provider.');
  const decide = options.decide || decisionProvider(mode);
  const timeoutMs = options.modelTimeoutMs ?? options.timeoutMs ?? (mode === 'codex' ? 35_000 : 15_000);
  const store = createStore(options.dbPath || ':memory:');
  const pullRequestTarget = options.pullRequestTarget;
  const publishReview = pullRequestTarget && githubPublisher(pullRequestTarget);
  const sessionTokens = new Map(actors.map(actor => [actor.id, randomUUID()]));
  const busy = new Set();
  let closed = false;

  function actorFor(request) {
    const cookie = request.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith('resolve_session='));
    const token = cookie?.slice('resolve_session='.length);
    return actors.find(actor => token && sessionTokens.get(actor.id) === token);
  }

  async function route(request, response) {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const method = request.method;
    const actor = actorFor(request);
    if (method === 'POST' && request.headers.origin) {
      let origin;
      try { origin = new URL(request.headers.origin); } catch { throw new AppError(403, 'Unexpected origin.'); }
      check(origin.host === request.headers.host && ['http:', 'https:'].includes(origin.protocol), 403, 'Unexpected origin.');
    }
    if (pathname === '/api/session' && method === 'GET') {
      return json(response, 200, sessionData(actorList.find(row => row.id === actor?.id) ?? null));
    }
    if (pathname === '/api/session' && method === 'POST') {
      const { actorId } = await requestBody(request);
      const selected = actorList.find(row => row.id === actorId);
      check(selected, 400, 'Choose a seeded demo account.');
      response.setHeader('Set-Cookie', 'resolve_session=' + sessionTokens.get(actorId) + '; Path=/; HttpOnly; SameSite=Strict');
      return json(response, 200, sessionData(selected));
    }
    if (method === 'GET' && Object.hasOwn(staticFiles, pathname)) {
      const [file, type] = staticFiles[pathname];
      const data = await readFile(new URL('../public/' + file, import.meta.url));
      response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
      return response.end(data);
    }
    check(pathname.startsWith('/api/'), 404, 'Page not found.');
    check(actor, 401, 'Select a demo account first.');
    if (pathname === '/api/cases' && method === 'GET') {
      const cases = store.list(actor).map(item => ({
        id: item.id, title: item.title, status: item.status, classification: item.classification,
        owner: item.owner, nextAction: item.nextAction, updatedAt: item.updatedAt, prdVersion: item.prd?.version
      }));
      return json(response, 200, { cases });
    }
    if (pathname === '/api/cases' && method === 'POST') {
      const input = await requestBody(request);
      return json(response, 201, { case: visible(store.create(actor, input.text, input.fixture)) });
    }
    if (pathname === '/api/sandbox/collections' && method === 'GET') {
      return json(response, 200, sandboxTool('collect').data.dashboard);
    }
    const match = pathname.match(/^\/api\/cases\/([a-f0-9-]{36})(?:\/(turn|actions))?$/);
    check(match, 404, 'Page not found.');
    const [, id, operation] = match;
    if (method === 'GET' && !operation) return json(response, 200, { case: visible(store.get(actor, id)) });
    check(method === 'POST' && operation, 405, 'Method not allowed.');
    const input = await requestBody(request);
    let item = store.get(actor, id);
    check(!busy.has(id), 409, 'A run is already in progress. Wait and refresh.');
    if (operation === 'actions') {
      if (input.type === 'publish_review') {
        check(actor.role === 'engineer', 403, 'Only an engineer can publish a draft review.');
        check(publishReview, 409, 'No GitHub sandbox is configured.');
        check(input.confirm === true && input.repository === pullRequestTarget.repository &&
          input.base === (pullRequestTarget.base ?? 'main'), 400, 'Confirm the exact configured repository and base branch.');
        check(item.review && item.status === 'needs_review', 409, 'A passing candidate is required.');
        check(reviewScopeMatches(item), 409, 'The passing candidate does not match the current case scope.');
        if (item.review.pullRequest) return json(response, 200, { case: visible(item) });
        busy.add(id);
        try {
          item.review.pullRequest = await publishReview(id, item.review);
          event(item, actor.id, 'draft_pr_created', 'Published the passing sandbox patch for human review.',
            { url: item.review.pullRequest.url });
          return json(response, 200, { case: visible(store.save(item)) });
        } finally {
          busy.delete(id);
        }
      }
      humanAction(item, actor, input);
      return json(response, 200, { case: visible(store.save(item)) });
    }
    const retry = input.action === 'retry';
    check(!input.action || retry, 400, 'Unknown turn action.');
    const text = retry ? '' : boundedText(input.text);
    const requestId = input.requestId ? boundedText(input.requestId, 100) : null;
    const key = requestId && fingerprint([actor.id, requestId]);
    const signature = fingerprint([text, retry]);
    if (key && Object.hasOwn(item.requests, key)) {
      check(item.requests[key] === signature, 409, 'Request ID was used for different input.');
      return json(response, 200, { case: visible(item) });
    }
    check(item.status !== 'closed', 409, 'This case is closed.');
    check(item.messages.length < 80 && item.evidence.length < 40, 409, 'Case limit reached. Start a linked follow-up case.');
    check(!retry || item.messages.some(message => message.actor !== 'agent'), 409, 'There is no previous turn to retry.');
    busy.add(id);
    try {
      await runTurn(item, actor, text, { decide, timeoutMs, mode, retry, history: store.list(actor) });
      if (key) item.requests[key] = signature;
      item = store.save(item);
      return json(response, 200, { case: visible(item) });
    } finally {
      busy.delete(id);
    }
  }

  function sessionData(actor) {
    return { actor, actors: actorList, mode, pullRequestTarget: pullRequestTarget && {
      repository: pullRequestTarget.repository, base: pullRequestTarget.base ?? 'main'
    } };
  }

  const server = createServer((request, response) => {
    route(request, response).catch(error => {
      if (!response.headersSent) json(response, error.status ?? 500, {
        error: error.status ? error.message : 'The server could not complete the operation.'
      });
      else response.end();
      if (!error.status) console.error(error.name, error.code ?? 'request_error');
    });
  });
  return {
    server, store, mode,
    async close() {
      if (closed) return;
      closed = true;
      if (server.listening) await new Promise(resolveClose => server.close(resolveClose));
      store.close();
    }
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dbPath = process.env.RESOLVE_DB || '.data/credresolve.sqlite';
  if (dbPath !== ':memory:') await mkdir(dirname(dbPath), { recursive: true });
  const pullRequestTarget = process.env.RESOLVE_GITHUB_REPOSITORY && process.env.RESOLVE_GITHUB_TOKEN ? {
    repository: process.env.RESOLVE_GITHUB_REPOSITORY, base: process.env.RESOLVE_GITHUB_BASE,
    token: process.env.RESOLVE_GITHUB_TOKEN
  } : undefined;
  const app = createApp({ dbPath, pullRequestTarget });
  const port = Number(process.env.PORT || 3400);
  app.server.listen(port, '127.0.0.1', () => console.log('CredResolve (' + app.mode + ') http://127.0.0.1:' + app.server.address().port));
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, async () => { await app.close(); });
}
