// Optional browser checks. The running application has no Playwright dependency.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createApp } from '../src/server.mjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href : 'playwright');
const live = process.argv.includes('--live');
const app = createApp({ dbPath: ':memory:', mode: live ? 'codex' : 'offline' });
const scope = 'North, 2026-12-12, compared to the payments ledger.';
const context = 'Operations agents spend 10 minutes per case writing after-call notes. Manual review before submission is required. Target 5 minutes.';
const errors = [];
let browser;
try {
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => errors.push(error.message));
  const at = (selector) => page.locator(selector);
  const click = selector => at(selector).click();
  const named = name => page.getByRole('button', { name, exact: true }).click();
  const ready = () => at('#case-panel[aria-busy="false"]').waitFor({ state: 'attached' });
  const role = async actor => {
    await at('#role').selectOption(actor);
    await ready();
    assert.equal(await at('#role').inputValue(), actor);
  };
  const fit = async () => {
    const clipped = await page.evaluate(() => {
      const nodes = document.querySelectorAll('html,.topbar,.case-panel,.conversation,.inspection-content,.demo-button,.composer-footer,dialog[open]');
      return [...nodes].filter(node => node.clientWidth && node.scrollWidth > node.clientWidth + 1)
        .map(node => node.id || node.className || node.tagName);
    });
    assert.deepEqual(clipped, [], 'Horizontal overflow');
  };
  const scenario = async number => {
    if (await at('#case-examples').isVisible()) await click('#case-examples');
    await at('.demo-button').nth(number - 1).click();
  };
  const submit = async text => {
    if (text) await at('#message').fill(text);
    const response = page.waitForResponse(res => res.url().endsWith('/turn'), { timeout: 240000 });
    await at('#message').press('Control+Enter');
    const result = await response;
    assert.ok(result.ok());
    const { case: current } = await result.json();
    await ready();
    const last = current.events.findLast(event => event.type === 'agent_step');
    if (current.events.at(-1)?.type === 'run_stopped') {
      console.log('Interrupted', current.events.at(-1).details.status, current.events.findLast(e => e.type === 'model_rejected')?.details.reason);
    }
    assert.equal(last?.details.mode, app.mode);
    if (live) assert.ok(last.details.usage?.output > 0, 'Missing Codex usage');
    assert.equal(await at('.message').count(), current.messages.length);
    await fit();
    console.log(app.mode, current.status, current.classification, 'model calls', current.modelCalls);
    return current;
  };
  await page.goto('http://127.0.0.1:' + app.server.address().port);
  await ready();
  assert.equal(await at('#model-mode').innerText(), live ? 'Live model' : 'Local reasoning');
  assert.equal(await at('.demo-button').count(), 5);
  assert.ok(await at('.demo-button').last().evaluate(node => node.getBoundingClientRect().bottom <= innerHeight));
  await click('#guide');
  assert.equal(await at('.guide-step').count(), 5);
  await page.keyboard.press('Escape');
  await scenario(4);
  await named('Start scenario 02');
  assert.match(await at('#message').inputValue(), /agent productivity/);

  await scenario(1);
  assert.equal((await submit()).status, 'waiting_for_input');
  const dashboard = await submit(scope);
  assert.equal(dashboard.status, 'needs_review');
  assert.match(await at('.current').innerText(), /₹1,300/);
  assert.match(await at('.current').innerText(), /₹800/);
  await click('.evidence-tags a:first-of-type');
  await click('.evidence-record[open] .raw-evidence summary');
  assert.match(await at('.raw-evidence[open] pre').innerText(), /DASH-20261212-NORTH/);
  await click('#activity-tab');
  assert.ok(await at('.trace li').count() > 2);
  await click('#overview-tab');
  await named('Switch to Ishan Patel');
  await ready();
  await named('Accept tested patch');
  await ready();
  await named('Switch to Asha Rao');
  await ready();
  await named('Confirm resolution');
  await ready();
  await click('#show-closed');
  assert.equal(await at('.case-item').count(), 1);
  await click('#show-pending');
  assert.equal(await at('.case-item').count(), 0);
  await click('#show-all');
  await click('#new-case');
  console.log('PASS 01 · reconciliation, linked evidence, engineer review and requester closure');

  await scenario(2);
  assert.equal((await submit()).status, 'waiting_for_input');
  const product = await submit(context);
  assert.equal(product.status, 'awaiting_approval');
  await page.getByText('Read current requirements').click();
  assert.match(await at('#overview').innerText(), /Source: Asha Rao/);
  assert.match(product.prd.sections.baseline, /10 minutes/i);
  console.log('PASS 02 · grounded PRD');

  await click('#new-case');
  await scenario(4);
  await click('.product-option');
  await named('Switch to Dev Shah');
  await ready();
  const conflict = await submit();
  assert.equal(conflict.status, 'conflicted');
  assert.deepEqual(conflict.prd.sections, product.prd.sections);
  assert.equal(conflict.tickets.length, 0);
  await named('Switch to Mira Singh');
  await ready();
  await named('Resolve conflict');
  await at('#dialog-choice').selectOption('keep');
  await at('#dialog-reason').fill('Keep agent review until quality is measured.');
  await named('Save decision');
  await ready();
  await named('Approve v' + (conflict.prd.version + 1));
  await ready();
  await page.getByRole('heading', { name: 'Engineering tickets (2)' }).waitFor();
  console.log('PASS 04 · select an existing PRD, resolve conflict and approve its revision');

  await role('requester');
  await scenario(3);
  async function dialer() {
    let result = await submit();
    if (result.status === 'waiting_for_input' && !result.evidence.some(row => row.data.outcome === 'policy_review')) {
      result = await submit('The denial occurred on 2026-12-12 at 19:15 Asia/Kolkata.');
    }
    return result;
  }
  assert.equal((await dialer()).status, 'verification');
  await click('#settings-shortcut');
  await page.getByLabel('Policy cutoff for new cases').selectOption('20');
  await click('#save-settings');
  await scenario(3);
  const mismatch = await dialer();
  assert.equal(mismatch.status, 'escalated');
  assert.equal(mismatch.classification, 'operational');
  await click('#settings-shortcut');
  await click('#reset-settings');
  await page.getByLabel('Conflicting policy records').check();
  await click('#save-settings');
  await scenario(3);
  const policy = await dialer();
  assert.ok(policy.evidence.some(row => row.data.outcome === 'policy_review'));
  assert.equal(policy.review, null);
  await click('#settings-shortcut');
  await click('#reset-settings');
  await click('#save-settings');
  console.log('PASS 03 · aligned, mismatched and conflicting policies');

  await scenario(5);
  await submit();
  const failed = await submit(scope);
  assert.equal(failed.status, 'escalated');
  assert.equal(failed.owner, 'engineer');
  assert.equal(failed.classification, 'bug');
  assert.ok(failed.evidenceIds.length && failed.evidenceIds.every(id => failed.evidence.some(item => item.id === id)));
  const attempts = failed.evidence.filter(item => item.tool === 'candidate');
  assert.equal(attempts.length, 2);
  assert.ok(attempts.every(item => item.data.passed === false));
  assert.ok(failed.review.tests.some(test => !test.passed && /missing payment identit/i.test(test.name)));
  assert.ok(await at('.check-results .negative:visible').count() > 0);
  console.log('PASS 05 · failed regression and escalation');

  await page.reload();
  await ready();
  for (const width of [1024, 820, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await fit();
    if (width <= 780) {
      await click('#show-details');
      await fit();
      await click('#activity-tab');
      await fit();
      await click('#overview-tab');
      await click('#hide-details');
    }
  }
  await click('#toggle-inbox');
  await at('#query').fill(product.id.slice(0, 8));
  assert.equal(await at('.case-item').count(), 1);
  await click('.case-item');
  await ready();
  assert.match(page.url(), new RegExp(product.id));
  await click('#toggle-inbox');
  await click('#new-case');
  await fit();
  await scenario(5);
  await fit();
  await role('observer');
  assert.equal(await at('.case-item').count(), 0);
  assert.equal(await at('#query').inputValue(), '');
  assert.equal(await at('#message').inputValue(), '');
  if (!live) {
    await page.setViewportSize({ width: 1280, height: 760 });
    await scenario(1);
    const draft = await at('#message').inputValue();
    await page.route('**/turn', route => route.fulfill({ status: 503, json: { error: 'Connection interrupted' } }), { times: 1 });
    await click('#send');
    await named('Retry');
    await ready();
    assert.equal(await at('.message:not(.agent) .message-text').count(), 1);
    assert.equal(await at('.message:not(.agent) .message-text').innerText(), draft);
    assert.equal(await at('#notice').isVisible(), false);
    assert.equal(await at('#message').inputValue(), '');
    console.log('PASS · connection error recovery with one requester message');
  }
  assert.deepEqual(errors, []);
  console.log('PASS · responsive layouts, mobile drawer, search, tenant isolation and no page errors');
} finally {
  await browser?.close();
  await app.close();
}
