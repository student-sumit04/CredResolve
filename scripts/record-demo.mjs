import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { exportDemoMp4 } from './record-demo.media.mjs';
import { createApp } from '../src/server.mjs';

const output = resolve(process.argv[2] ?? 'docs/credresolve-demo.mp4');
assert.match(output, /\.(mp4|webm)$/, 'Use an .mp4 or .webm output path.');
const pace = Number(process.env.DEMO_PACE ?? 1);
assert.ok(Number.isFinite(pace) && pace > 0 && pace <= 1, 'DEMO_PACE must be between 0 and 1.');
const hold = ms => pause(ms * pace);
const viewport = { width: 1440, height: 1120 };
const scope = 'North team, 2026-12-12. I compared it with the payments ledger.';
const afterCall = 'Operations agents spend 10 minutes per case writing after-call notes. Target 5 minutes. Manual review is required before submission.';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href : 'playwright');

await using appResources = {
  app: createApp({ dbPath: ':memory:', mode: 'offline' }),
  async [Symbol.asyncDispose]() { await this.app.close(); },
};
const { app } = appResources;
app.server.listen(0, '127.0.0.1');
await once(app.server, 'listening');

const recordingDir = await mkdtemp(join(tmpdir(), 'credresolve-demo-'));
let browser;
let context;
try {
  browser = await chromium.launch();
  context = await browser.newContext({ viewport, recordVideo: { dir: recordingDir, size: viewport } });
  const page = await context.newPage();
  const recordingStarted = performance.now();
  const video = page.video();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const ready = () => page.locator('#case-panel[aria-busy="false"]').waitFor();
  const session = await context.request.post(base + '/api/session', { data: { actorId: 'requester' } });
  assert.ok(session.ok());
  await page.goto(base);
  await ready();
  assert.equal(await page.locator('#role').inputValue(), 'requester');

  // These overlays are only present in the recording browser.
  await page.evaluate(() => {
    document.body.style.height = 'calc(100dvh - 96px)';
    const caption = document.createElement('section');
    caption.id = 'recording-caption';
    caption.setAttribute('aria-hidden', 'true');
    Object.assign(caption.style, {
      position: 'fixed', inset: 'auto 0 0', height: '96px', zIndex: '9000',
      background: '#1f2346', color: '#fff', padding: '14px 42px',
      display: 'grid', alignContent: 'center', gap: '5px', pointerEvents: 'none',
      font: '500 19px/1.4 system-ui, sans-serif',
    });
    const label = document.createElement('strong');
    Object.assign(label.style, {
      color: '#c0bcff', fontSize: '12px', letterSpacing: '.09em', textTransform: 'uppercase',
    });
    caption.append(label, document.createElement('div'));
    document.body.append(caption);

    const cursor = document.createElement('div');
    cursor.setAttribute('aria-hidden', 'true');
    Object.assign(cursor.style, {
      position: 'fixed', top: '0', left: '0', zIndex: '9999', pointerEvents: 'none',
      width: '20px', height: '20px', margin: '-10px', borderRadius: '50%',
      border: '2px solid white', background: '#5549e7cc', boxShadow: '0 1px 6px #21184788',
      visibility: 'hidden',
    });
    document.body.append(cursor);
    document.addEventListener('pointermove', event => {
      const root = document.querySelector('dialog[open]') ?? document.body;
      if (cursor.parentElement !== root) root.append(cursor);
      cursor.style.visibility = 'visible';
      cursor.style.transform = 'translate(' + event.clientX + 'px,' + event.clientY + 'px)';
    });
    document.addEventListener('pointerdown', () => {
      cursor.animate(
        [{ outline: '2px solid #756afb', outlineOffset: '0px' },
          { outline: '2px solid transparent', outlineOffset: '13px' }],
        { duration: 410, easing: 'ease-out' },
      );
    }, true);
  });

  const chapter = {
    intro: 'CredResolve · Recorded on synthetic data · Offline inference',
    dashboard: 'Scenario 1 / 5 · Dashboard discrepancy',
    productivity: 'Scenario 2 / 5 · Agent productivity',
    conflict: 'Scenario 4 / 5 · Conflicting requirements',
    calling: 'Scenario 3 / 5 · Calling policy',
    repair: 'Scenario 5 / 5 · Failed repair',
  };
  async function caption(title, sentence, milliseconds = 0) {
    const seconds = ((performance.now() - recordingStarted) / 1000).toFixed(1);
    console.log(seconds + 's | ' + title + ' | ' + sentence);
    await page.locator('#recording-caption').evaluate((node, { title, sentence }) => {
      node.firstElementChild.textContent = title;
      node.lastElementChild.textContent = sentence;
    }, { title, sentence });
    await hold(milliseconds);
  }

  let pointer = { x: 745, y: 475 };
  await page.mouse.move(pointer.x, pointer.y);
  const byButton = name => page.getByRole('button', { name, exact: true });
  async function show(locator, block = 'nearest') {
    await locator.waitFor();
    await locator.evaluate((node, position) => node.scrollIntoView({ behavior: 'smooth', block: position }), block);
    await hold(490);
    await locator.scrollIntoViewIfNeeded();
  }
  async function approach(locator) {
    await show(locator);
    const rect = await locator.boundingBox();
    assert.ok(rect, 'Expected an on-screen control');
    const x = rect.x + rect.width * 0.5;
    const y = rect.y + rect.height * 0.5;
    const distance = Math.hypot(x - pointer.x, y - pointer.y);
    const steps = pace < 0.5 ? 3 : Math.max(7, Math.min(25, Math.ceil(distance / 30)));
    for (let index = 1; index <= steps; index++) {
      const fraction = index / steps;
      const eased = fraction * fraction * (3 - 2 * fraction);
      const curve = Math.sin(Math.PI * fraction) * Math.min(26, distance / 9);
      await page.mouse.move(pointer.x + (x - pointer.x) * eased, pointer.y + (y - pointer.y) * eased - curve);
      await hold(13);
    }
    pointer = { x, y };
    await hold(155);
  }
  async function click(locator) {
    await approach(locator);
    await locator.click({ position: await locator.evaluate(node => {
      const { width, height } = node.getBoundingClientRect();
      return { x: width / 2, y: height / 2 };
    }), delay: 70 * pace });
    await hold(320);
  }
  async function type(locator, text) {
    await click(locator);
    await locator.fill('');
    const chunks = text.match(/\S+\s*/g) ?? [text];
    for (const word of chunks) {
      await page.keyboard.type(word, { delay: (12 + word.length % 7) * pace });
      if (/[.,]\s*$/.test(word)) await hold(130);
    }
    await hold(350);
  }
  async function select(locator, value) {
    await approach(locator);
    await locator.focus();
    await hold(480);
    await locator.selectOption(value);
    await hold(300);
  }
  async function post(suffix, interaction) {
    const [response] = await Promise.all([
      page.waitForResponse(result => result.request().method() === 'POST' &&
        new URL(result.url()).pathname.endsWith(suffix)),
      interaction(),
    ]);
    const data = await response.json();
    assert.ok(response.ok(), data.error);
    await ready();
    return data.case;
  }
  const action = name => post('/actions', () => click(byButton(name)));
  const submit = () => post('/turn', () => click(page.locator('#send')));
  async function reply(text) {
    await type(page.locator('#message'), text);
    return submit();
  }
  async function chooseScenario(label) {
    await click(page.locator('#demo-controls').getByRole('button', { name: label }));
  }

  await caption(chapter.intro, 'Watch an operations request go from intake to evidence, review, and a verified outcome.', 4800);
  await caption(chapter.dashboard, 'Asha reports that the collections dashboard is showing incorrect numbers.', 2000);
  await chooseScenario(/dashboard numbers/i);
  assert.equal((await submit()).status, 'waiting_for_input');
  await caption(chapter.dashboard, 'Resolve asks for the team, date, and comparison source. Asha supplies the missing context.', 3600);
  const dashboard = await reply(scope);
  assert.equal(dashboard.status, 'needs_review');
  assert.equal(dashboard.classification, 'bug');
  const reconciliation = dashboard.evidence.find(item => item.data.reconciliation).data.reconciliation;
  assert.equal(reconciliation.actualTotal, 1300);
  assert.equal(reconciliation.expectedTotal, 800);
  await caption(chapter.dashboard, 'The dashboard shows ₹1,300. The ledger shows ₹800 in unique successful payments.', 3800);
  await click(page.locator('#overview .evidence-tags a').first());
  await caption(chapter.dashboard, 'The source links open the records behind the decision.', 3200);
  await click(page.locator('#overview-tab'));
  await click(page.getByText('Candidate diff', { exact: true }));
  await show(page.locator('#overview .check-results'), 'center');
  assert.ok(dashboard.review.tests.length === 4 && dashboard.review.tests.every(test => test.passed));
  await caption(chapter.dashboard, 'The candidate excludes failed payments and counts each payment ID once. All four regression checks pass.', 4500);
  await post('/session', () => click(byButton('Switch to Ishan Patel')));
  assert.equal((await action('Accept tested patch')).status, 'verification');
  await post('/session', () => click(byButton('Switch to Asha Rao')));
  assert.equal((await action('Confirm resolution')).status, 'closed');
  await caption(chapter.dashboard, 'Ishan accepts the tested candidate. Asha verifies the result and closes the case.', 3900);

  await caption(chapter.productivity, 'Start a new case with a broad request to improve agent productivity.', 2100);
  await click(page.locator('#new-case'));
  await chooseScenario(/agent productivity/i);
  assert.equal((await submit()).status, 'waiting_for_input');
  await caption(chapter.productivity, 'Resolve asks which task takes time and how the team measures it.', 3400);
  const draft = await reply(afterCall);
  assert.equal(draft.status, 'awaiting_approval');
  assert.equal(draft.prd.baselineSource.actor, 'requester');
  await click(page.getByText('Read current requirements', { exact: true }));
  await show(page.getByRole('heading', { name: 'Current baseline', exact: true }), 'center');
  await caption(chapter.productivity, 'The draft attributes the 10-minute baseline to Asha, records a 5-minute target, and keeps manual review.', 4400);

  await caption(chapter.conflict, 'Keep this product case open. A second stakeholder will propose a different review policy.', 2300);
  await click(page.locator('#case-examples'));
  await chooseScenario(/stakeholder conflict/i);
  await post('/session', () => click(byButton('Switch to Dev Shah')));
  const conflict = await submit();
  assert.equal(conflict.status, 'conflicted');
  assert.equal(conflict.tickets.length, 0);
  assert.deepEqual(conflict.prd.sections, draft.prd.sections);
  await show(page.getByRole('heading', { name: /^Conflict ·/ }), 'center');
  await caption(chapter.conflict, 'Dev wants automatic submission. Resolve preserves the existing agreement and pauses approval.', 4300);
  await post('/session', () => click(byButton('Switch to Mira Singh')));
  await click(byButton('Resolve conflict'));
  await type(page.locator('#dialog-reason'), 'Keep manual review until we can measure draft quality.');
  const resolved = await action('Save decision');
  assert.ok(resolved.prd.version > conflict.prd.version);
  const approved = await action('Approve v' + resolved.prd.version);
  assert.equal(approved.prd.approved, true);
  assert.equal(approved.tickets.length, 2);
  await show(page.getByRole('heading', { name: 'Engineering tickets (2)' }), 'center');
  await caption(chapter.conflict, 'Mira records her decision, approves the revised requirements, and creates two linked engineering tickets.', 4500);

  await caption(chapter.calling, 'Switch back to Asha and investigate a call that was blocked after 7 PM.', 2200);
  await post('/session', () => select(page.locator('#role'), 'requester'));
  await click(page.locator('#new-case'));
  await chooseScenario(/calling restriction/i);
  const aligned = await submit();
  assert.equal(aligned.status, 'verification');
  assert.equal(aligned.classification, 'operational');
  assert.ok(aligned.events.some(event => event.type === 'reclassified'));
  await caption(chapter.calling, 'The call was blocked at 7:15 PM. Both the policy and dialer say 7 PM, so the denial is expected.', 4400);
  await click(page.locator('#new-case'));
  await click(page.locator('#settings'));
  await caption(chapter.calling, 'Change only the policy cutoff. The dialer still stops calls at 7 PM.', 2100);
  await select(page.getByLabel('Policy cutoff for new cases'), '20');
  await click(page.locator('#save-settings'));
  await chooseScenario(/calling restriction/i);
  const mismatch = await submit();
  assert.equal(mismatch.status, 'escalated');
  assert.ok(mismatch.evidence.some(item => item.data.outcome === 'configuration_issue'));
  await caption(chapter.calling, 'With an 8 PM policy and a 7 PM dialer cutoff, the same complaint goes to configuration review.', 4400);

  await caption(chapter.repair, 'Start a fresh dashboard case with the failure fixture. It introduces an incomplete first fix and a missing payment ID.', 2400);
  await click(page.locator('#new-case'));
  await chooseScenario(/failed autonomous fix/i);
  await hold(1500);
  assert.equal((await submit()).status, 'waiting_for_input');
  const failed = await reply(scope);
  assert.equal(failed.status, 'escalated');
  assert.equal(failed.owner, 'engineer');
  const attempts = failed.evidence.filter(item => item.tool === 'candidate');
  assert.equal(attempts.length, 2);
  assert.ok(attempts.every(item => item.data.passed === false));
  await click(page.locator('#evidence-tab'));
  await click(page.locator('#evidence-' + attempts[0].id + ' > summary'));
  await caption(chapter.repair, 'The first candidate still counts a retry. The test finds ₹1,100 where it expects ₹800.', 4200);
  await click(page.locator('#evidence-' + attempts[0].id + ' > summary'));
  await click(page.locator('#evidence-' + attempts[1].id + ' > summary'));
  await caption(chapter.repair, 'The revised candidate hits a missing payment ID. Both failed attempts stay attached to the case.', 4200);
  await click(page.locator('#overview-tab'));
  await caption(chapter.repair, 'Resolve escalates to Ishan with the evidence and failed checks. The case stays open.', 4300);
  await click(page.locator('#activity-tab'));
  await caption('CredResolve · Audit history', 'The case history records the retry, test outcomes, and engineering handoff.', 5200);
  assert.deepEqual(errors, []);

  await context.close();
  context = undefined;
  const recordedPath = await video.path();
  await mkdir(dirname(output), { recursive: true });
  if (output.endsWith('.mp4')) {
    const playable = await exportDemoMp4(browser, recordedPath, output);
    console.log('Verified playback at ' + playable.width + '×' + playable.height + ' for ' + playable.duration.toFixed(1) + ' seconds');
  } else {
    await video.saveAs(output);
  }
  console.log('Recorded five browser scenarios to ' + output);
} finally {
  await context?.close();
  await browser?.close();
  await rm(recordingDir, { recursive: true, force: true });
}
