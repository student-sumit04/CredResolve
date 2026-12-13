import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { exportDemoMp4 } from './record-demo.media.mjs';

const OUTPUT = resolve(process.argv[2] ?? 'docs/credresolve-demo.mp4');
assert.match(OUTPUT, /\.(mp4|webm)$/, 'Use an .mp4 or .webm output path.');
const VIEWPORT = { width: 1440, height: 1120 };
const DASHBOARD = 'The collection dashboard is showing incorrect numbers.';
const SCOPE = 'North, 2026-12-12, compared to the payments ledger.';
const DIALER = 'The system is not allowing agents to call customers after 7 PM. Please fix this.';
const PRODUCTIVITY = 'We need AI to improve agent productivity.';
const AFTER_CALL = 'Operations agents spend 10 minutes per case writing after-call notes. Manual review before submission is required. Target 5 minutes.';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE)).href
  : 'playwright');
const { createApp } = await import('../src/server.mjs');

const app = createApp({ dbPath: ':memory:', mode: 'offline' });
let browser;
let context;
let recordingDir;
try {
  app.server.listen(0, '127.0.0.1');
  await once(app.server, 'listening');
  browser = await chromium.launch();
  recordingDir = await mkdtemp(join(tmpdir(), 'credresolve-demo-'));
  context = await browser.newContext({ viewport: VIEWPORT,
    recordVideo: { dir: recordingDir, size: VIEWPORT }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const video = page.video();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const baseUrl = `http://127.0.0.1:${app.server.address().port}`;
  const session = await context.request.post(baseUrl + '/api/session', { data: { actorId: 'requester' } });
  assert.ok(session.ok(), 'Could not open the synthetic requester session');
  await page.goto(baseUrl);
  await page.locator('#role').locator('option[value="requester"]').waitFor({ state: 'attached' });
  await page.locator('#case-panel[aria-busy="false"]').waitFor();
  assert.equal(await page.locator('#role').inputValue(), 'requester');

  async function caption(chapter, sentence, milliseconds = 0) {
    await page.evaluate(({ chapter, sentence }) => {
      let overlay = document.getElementById('recording-caption');
      if (!overlay) {
        document.body.style.height = 'calc(100dvh - 103px)';
        overlay = document.createElement('div');
        overlay.id = 'recording-caption';
        overlay.setAttribute('aria-hidden', 'true');
        Object.assign(overlay.style, {
          position: 'fixed', zIndex: '9999', pointerEvents: 'none', bottom: '13px', left: '50%',
          transform: 'translateX(-50%)', width: 'min(1000px,95vw)', padding: '12px 20px',
          borderRadius: '13px', boxSizing: 'border-box', background: '#202344', color: '#fff',
          border: '1px solid #414478', boxShadow: '0 8px 28px #10263055',
          font: '600 17px/1.38 system-ui,sans-serif', display: 'grid', gap: '4px',
        });
        document.body.append(overlay);
      }
      const label = document.createElement('span');
      Object.assign(label.style, {
        color: '#bdb9ff', fontSize: '12px', fontWeight: '750', textTransform: 'uppercase', letterSpacing: '0.07em',
      });
      label.textContent = chapter;
      const detail = document.createElement('div');
      detail.textContent = sentence;
      overlay.replaceChildren(label, detail);
    }, { chapter, sentence });
    if (milliseconds) await pause(milliseconds);
  }

  async function post(pathSuffix, interaction) {
    const response = page.waitForResponse(result => result.request().method() === 'POST' &&
      new URL(result.url()).pathname.endsWith(pathSuffix));
    await interaction();
    const result = await response;
    const data = await result.json();
    assert.ok(result.ok(), `${result.status()} ${data.error ?? ''}`);
    await page.locator('#case-panel[aria-busy="false"]').waitFor();
    return data.case;
  }

  async function submit(text) {
    await page.locator('#message').fill(text);
    const response = await post('/turn', () => page.locator('#send').click());
    assert.ok(response?.id, 'No case returned by turn');
    return response;
  }

  async function chooseActor(actor) {
    if (await page.locator('#role').inputValue() === actor) return;
    await post('/session', () => page.locator('#role').selectOption(actor));
  }

  async function chooseScenario(label) {
    if (await page.locator('#case-examples').isVisible()) await page.locator('#case-examples').click();
    await page.locator('#demo-controls').getByRole('button', { name: label }).click();
  }

  async function reveal(name) {
    const detail = page.locator('#inspector summary').filter({ hasText: name }).first();
    await detail.waitFor();
    const isOpen = await detail.evaluate(node => node.parentElement.open);
    if (!isOpen) await detail.click();
    await detail.evaluate(node => node.scrollIntoView({ block: 'start' }));
  }

  await caption('Resolve · Synthetic data · Offline decision engine',
    'An operations workspace for clarifying requests, investigating evidence, and closing the loop with human review.', 4000);

  await caption('Scenario 3 · Reconsider an apparent bug',
    'The initial complaint asks for a fix. Resolve checks the denial, local configuration, and effective fictional policy.');
  await chooseScenario(/calling restriction/i);
  const aligned = await submit(DIALER);
  assert.equal(aligned.classification, 'operational');
  assert.match(aligned.reason, /policy|intentional|restriction/i);
  await caption('Scenario 3 · Policy explains the restriction',
    'The policy and configured cutoff both say 7 PM. The attempted call at 7:15 PM was denied as expected.', 4200);

  await page.locator('#settings-shortcut').click();
  await page.getByLabel('Policy cutoff for new cases').selectOption('20');
  await page.locator('#save-settings').click();
  await chooseScenario(/calling restriction/i);
  const mismatch = await submit(DIALER);
  assert.equal(mismatch.classification, 'operational');
  assert.match(mismatch.reason, /configuration|mismatch/i);
  assert.notEqual(mismatch.reason, aligned.reason);
  await caption('Scenario 3 · Same complaint, different evidence',
    'Policy now allows calls until 8 PM. The 7 PM configuration stays the same, so Resolve routes the mismatch for review.', 5500);

  await page.locator('#settings-shortcut').click();
  await page.locator('#reset-settings').click();
  await page.locator('#save-settings').click();
  await caption('Scenario 1 · Ambiguous dashboard discrepancy',
    'The report has no team, date, or comparison source. Resolve asks a contextual follow-up.');
  await chooseScenario(/dashboard numbers/i);
  const dashboard = await submit(DASHBOARD);
  assert.equal(dashboard.status, 'waiting_for_input');
  await caption('Scenario 1 · Collect the missing scope',
    'We provide North, December 12, 2026, and the payments ledger as the comparison source.', 3700);
  const investigated = await submit(SCOPE);
  assert.equal(investigated.classification, 'bug');
  assert.ok(investigated.evidence.some(item => JSON.stringify(item).includes('1300')));
  await page.locator('#evidence-tab').click();
  await reveal(/collection dashboard and ledger/i);
  await caption('Scenario 1 · Reproduced in the sample application',
    'The dashboard reports ₹1,300. Unique successful payments add up to ₹800. The sandbox exposes the records and calculation.', 5200);

  await caption('Scenario 5 · Failed autonomous resolution',
    'We enable the labeled failure fixture. The first candidate filters failed payments but still counts a retried event.');
  await chooseScenario(/failed autonomous fix/i);
  await submit(DASHBOARD);
  const failed = await submit(SCOPE);
  assert.equal(failed.status, 'escalated');
  assert.ok(failed.evidence.some(item => JSON.stringify(item).includes('"passed":false')));
  await page.locator('#evidence-tab').click();
  await reveal(/candidate failed validation/i);
  await caption('Scenario 5 · Failed assertions and escalation',
    'The retry cannot reconcile a missing payment identity. Resolve assigns engineering an escalation with the failed checks and evidence.', 5500);

  await caption('Scenario 2 · Turn a broad goal into a requirement',
    'The request says “improve agent productivity.” Resolve asks which workflow, users, and outcome matter.');
  await chooseScenario(/agent productivity/i);
  const initial = await submit(PRODUCTIVITY);
  assert.equal(initial.status, 'waiting_for_input');
  await caption('Scenario 2 · Capture measurable context',
    'Agents spend 10 minutes writing notes. We propose five minutes and require agent review before submission.', 4000);
  const drafted = await submit(AFTER_CALL);
  assert.equal(drafted.status, 'awaiting_approval');
  assert.ok(drafted.prd?.sections.acceptance);
  await reveal(/read current requirements/i);
  await page.getByRole('heading', { name: 'Current baseline', exact: true }).scrollIntoViewIfNeeded();
  await caption('Scenario 2 · Review the PRD',
    'The draft retains the supplied baseline, target, and required review. It includes options, acceptance criteria, and open questions.', 4900);

  await caption('Scenario 4 · Two stakeholders disagree',
    'A second stakeholder asks for immediate submission. The case keeps the existing review requirement and logs the proposed change.');
  await chooseActor('sponsor');
  await chooseScenario(/stakeholder conflict/i);
  const conflicted = await submit('Require automatic submission without manual review.');
  assert.equal(conflicted.status, 'conflicted');
  assert.equal(conflicted.tickets.length, 0);
  assert.equal(conflicted.prd.sections.reviewPolicy, drafted.prd.sections.reviewPolicy);
  await page.getByRole('heading', { name: /^Conflict ·/ }).scrollIntoViewIfNeeded();
  await caption('Scenario 4 · Preserve both positions',
    'Approval waits until the designated reviewer records a decision. Prior versions and both stakeholder positions stay visible.', 5200);
  await chooseActor('stakeholder');
  await page.getByRole('button', { name: 'Resolve conflict', exact: true }).click();
  await page.locator('#dialog-choice').selectOption('keep');
  await page.locator('#dialog-reason').fill('Preserve agent review until quality is measured.');
  const resolved = await post('/actions', () => page.getByRole('button', { name: 'Save decision', exact: true }).click());
  assert.ok(resolved.prd.version > conflicted.prd.version);
  const approved = await post('/actions', () => page.getByRole('button', { name: `Approve v${resolved.prd.version}`, exact: true }).click());
  assert.equal(approved.prd.approved, true);
  assert.ok(approved.tickets.length > 0);
  await page.getByRole('heading', { name: /^Engineering tickets/ }).evaluate(node => node.scrollIntoView({ block: 'start' }));
  await caption('Scenario 4 · Resolve, approve, and assign',
    'The designated stakeholder keeps the original requirement, approves the new version, and creates linked engineering tickets.', 4500);

  assert.deepEqual(errors, [], 'Browser reported an unhandled error');
  await caption('Resolve · Five assignment scenarios',
    'Recorded from the running application with synthetic fixtures and the offline decision engine. The release includes repeatable evaluation cases.', 4500);
  await context.close();
  context = undefined;
  await mkdir(dirname(OUTPUT), { recursive: true });
  const recordedPath = await video.path();
  assert.equal(dirname(recordedPath), recordingDir);
  if (OUTPUT.endsWith('.mp4')) {
    const playable = await exportDemoMp4(browser, recordedPath, OUTPUT);
    console.log(`Verified playback at ${playable.width}×${playable.height} for ${playable.duration.toFixed(1)} seconds`);
  } else {
    await video.saveAs(OUTPUT);
  }
  await rm(recordedPath);
  await rmdir(recordingDir);
  console.log(`Recorded five browser scenarios to ${OUTPUT}`);
} finally {
  await context?.close();
  await browser?.close();
  await app.close();
}
