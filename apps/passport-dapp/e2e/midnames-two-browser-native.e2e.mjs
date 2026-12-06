// Explicit live Ledger 9 acceptance. Run against `midnames-local-demo up`
// with two funded claim lanes. Every browser has an independent profile and
// mock passkey; all ACC and claim transactions use the real local services.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { nativeBrowserEngines, openNativeBrowserProfile } from './midnames-native-browser.mjs';
import { claimReceipt } from '../src/midnames/claim-receipt.ts';
import { claimDispatchPath } from '../src/midnames/claim-dispatch.ts';
import { claimStatusPath } from '../src/midnames/claim-preparation-transport.ts';
import { saveIsolationReceipt } from '../../../scripts/qualification/native-isolation-files.mjs';

assert.equal(process.env.PASSPORT_MIDNAMES_TWO_BROWSER_NATIVE, '1');
const output = resolve(process.argv[2] ?? '');
assert.ok(process.argv[2] && output === process.argv[2], 'Pass an absolute private output path.');
const requestedMode = process.argv[3];
const pauseAfterFirst = requestedMode === '--pause-after-first';
const overlap = requestedMode === '--overlap';
const dropFirstDispatchResponse = requestedMode === '--drop-first-dispatch-response';
const resumeMode =
  pauseAfterFirst || overlap || dropFirstDispatchResponse ? undefined : requestedMode;
assert.ok(
  !requestedMode ||
    pauseAfterFirst ||
    overlap ||
    dropFirstDispatchResponse ||
    [
      '--resume-accounts',
      '--resume-claims',
      '--resume-originals',
      '--resume-failed',
      '--verify-completed',
    ].includes(resumeMode),
  'Unsupported native resume mode.',
);
const resuming = !!resumeMode;
const requestedSecondBrowser = process.env.PASSPORT_MIDNAMES_SECOND_BROWSER;
assert.ok(
  requestedSecondBrowser === undefined ||
    requestedSecondBrowser === 'chromium' ||
    requestedSecondBrowser === 'webkit',
  'Choose chromium or webkit for the second browser.',
);
mkdirSync(output, { recursive: true, mode: 0o700 });
assert.equal(statSync(output).mode & 0o077, 0, 'Output directory must be private.');
const journalPath = join(output, 'two-browser-native.json');
const journal = resuming
  ? JSON.parse(readFileSync(journalPath, 'utf8'))
  : {
      schemaVersion: 1,
      names: ['a', 'b'].map((lane) => `e2e381${lane}-${randomBytes(5).toString('hex')}.night`),
      phase: 'prepared',
      accounts: [],
      claims: [],
      dispatches: [],
      browserEngines: ['chromium', requestedSecondBrowser ?? 'chromium'],
    };
const browserEngines = nativeBrowserEngines(journal);
if (resuming && requestedSecondBrowser)
  assert.equal(
    browserEngines[1],
    requestedSecondBrowser,
    'The saved browser engine differs from this continuation.',
  );
if (resuming) {
  assert.equal(journal.schemaVersion, 1);
  if (resumeMode === '--verify-completed')
    assert.match(journal.phase, /^both-registered(?:-after-retry)?$/);
  else if (resumeMode === '--resume-failed')
    assert.equal(journal.phase, 'stopped-for-reconciliation');
  assert.ok(journal.accounts.length <= 2);
  if (resumeMode === '--resume-originals') {
    assert.equal(journal.accounts.length, 2, 'Both ACCs must be retained for original resume.');
    assert.ok(journal.claims.length >= 1 && journal.claims.length <= 2);
    assert.ok(journal.dispatches.length <= journal.claims.length);
    for (const phase of journal.dispatches)
      assert.ok(['attempted', 'sent-or-unknown'].includes(phase));
  } else if (resumeMode === '--resume-failed' || resumeMode === '--verify-completed') {
    assert.equal(journal.claims.length, 2, 'Both originals must be recorded.');
    assert.equal(journal.dispatches[0], 'sent-or-unknown');
    assert.ok(
      resumeMode === '--resume-failed'
        ? ['attempted', 'sent-or-unknown'].includes(journal.dispatches[1])
        : journal.dispatches[1] === 'sent-or-unknown',
    );
  } else {
    assert.deepEqual(journal.claims, [], 'Claims require their own original reconciliation.');
    assert.deepEqual(journal.dispatches, [], 'Sent originals cannot use account-only resume.');
  }
  if (resumeMode === '--resume-claims')
    assert.equal(journal.accounts.length, 2, 'Both ACCs must be retained for claim-only resume.');
} else assert.equal(existsSync(journalPath), false, 'Retained run exists; reconcile it first.');
const names = journal.names;
assert.equal(names.length, 2);
assert.notEqual(names[0], names[1]);
for (const name of names) assert.match(name, /^e2e381[ab]-[0-9a-f]{10}\.night$/);
function save() {
  saveIsolationReceipt(journalPath, journal);
}
if (!resuming) save();
const contexts = [];
const pages = [];
const sends = [0, 0];
const network = [];
const proofNetwork = [
  { publicParameters: 0, nonGetPublicParameters: 0, privateProofRequests: 0 },
  { publicParameters: 0, nonGetPublicParameters: 0, privateProofRequests: 0 },
];
const droppedResponses = [];
const origin = 'http://localhost:5173';
async function open(index) {
  const context = await openNativeBrowserProfile(output, index, browserEngines);
  contexts.push(context);
  const page = await context.newPage();
  pages.push(page);
  if (index === 0 && dropFirstDispatchResponse) {
    // Let the real sponsor receive and acknowledge the original, then lose
    // only the browser's response. Its journal and transaction stay intact.
    await page.route(`**${claimDispatchPath}`, async (route) => {
      if (droppedResponses.length !== 0) {
        droppedResponses.push({ browser: 1, duplicateAttempt: true });
        journal.droppedResponses = droppedResponses;
        save();
        await route.abort('failed');
        return;
      }
      let status;
      try {
        status = (await route.fetch({ timeout: 15_000 })).status();
      } catch {
        status = 'transport-error';
      }
      droppedResponses.push({ browser: 1, status });
      journal.droppedResponses = droppedResponses;
      save();
      await route.abort('failed');
    });
  }
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path === claimDispatchPath) sends[index]++;
    if (path === '/owner-artifact/params/15') {
      proofNetwork[index].publicParameters++;
      if (request.method() !== 'GET') proofNetwork[index].nonGetPublicParameters++;
    }
    if (path.startsWith('/owner-proof/')) proofNetwork[index].privateProofRequests++;
  });
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (path.startsWith('/owner-') || path.startsWith('/v1/midnames/claim/'))
      network.push({ browser: index + 1, path, status: response.status() });
  });
  page.on('requestfailed', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/owner-') || path.startsWith('/v1/midnames/claim/'))
      network.push({ browser: index + 1, path, failure: request.failure()?.errorText });
  });
  page.on('pageerror', (error) => console.error(`browser ${index + 1}: ${error.message}`));
  await page.goto(`${origin}/?mockPasskey`, { waitUntil: 'domcontentloaded' });
  await page
    .locator('#status')
    .filter({ hasText: /^Ready\./ })
    .waitFor({ state: 'attached', timeout: 60_000 });
  return page;
}

async function driveCeremonies(page, done, timeout = 600_000) {
  const deadline = Date.now() + timeout;
  let status = '';
  while (Date.now() < deadline) {
    const dialog = page.locator('#ceremony-dialog');
    if (await dialog.isVisible()) {
      const retirement = page.locator('#consent-retirement-ack');
      if ((await retirement.isVisible()) && !(await retirement.isChecked()))
        await retirement.check();
      const continueButton = page.locator('#ceremony-continue');
      if (await continueButton.isEnabled()) await continueButton.click();
    }
    if (await done()) return;
    status = (await page.locator('#status').textContent())?.trim() ?? '';
    if (/failed|refused|outcome unknown/i.test(status) && !(await dialog.isVisible()))
      throw new Error(`Account setup stopped: ${status}`);
    await delay(500);
  }
  throw new Error(`Account setup did not settle: ${status}`);
}

async function ensureAccount(page, index) {
  const savedCredential = await page.evaluate(
    () => localStorage.getItem('passport-dev:mock-passkey:v1') !== null,
  );
  if (savedCredential) await page.locator('#open').click();
  else {
    assert.equal(journal.accounts[index], undefined, 'A saved ACC lost its browser credential.');
    await page.locator('#create').click();
  }
  await driveCeremonies(
    page,
    async () => await page.locator('#account-facts .value[title]').isVisible(),
  );
  const address = await page.locator('#account-facts .value[title]').first().getAttribute('title');
  assert.match(address ?? '', /^[a-f0-9]{64}$/);
  const activated = await page.evaluate(() =>
    [...document.querySelectorAll('#account-state-facts .fact')]
      .find((row) => row.querySelector('dt')?.textContent?.trim() === 'Activated')
      ?.querySelector('dd .value')
      ?.textContent?.trim(),
  );
  assert.equal(activated, 'Yes', `browser ${index + 1}: ACC is not activated.`);
  if (journal.accounts[index]) assert.equal(journal.accounts[index], address);
  journal.accounts[index] = address;
  if (resumeMode !== '--verify-completed') journal.phase = `account-${index + 1}-activated`;
  save();
  console.log(`browser ${index + 1}: activated ${address}`);
  return address;
}

async function reviewQuote(page, index) {
  const name = names[index];
  await page.locator('#claim-recovery-name').fill(name);
  await page.locator('#claim-review-quote').click();
  await page
    .locator('#claim-quote-summary')
    .getByText(`Register ${name}`)
    .waitFor({ timeout: 90_000 });
  const summary = await page.locator('#claim-quote-summary').innerText();
  for (const required of [
    `Register ${name}`,
    `Passport account ${journal.accounts[index]}`,
    'Network undeployed',
    'Registry price',
    'Maximum sponsor fee',
    'Quote expires',
  ])
    assert.ok(summary.includes(required), `browser ${index + 1}: quote omits ${required}`);
}

async function finishPreparation(page, index) {
  const name = names[index];
  await page.waitForFunction(
    () =>
      /No transaction has been sent|Original receipt saved|Claim check unavailable|expired|refused|failed/i.test(
        document.querySelector('#claim-recovery-status')?.textContent ?? '',
      ),
    undefined,
    { timeout: 180_000 },
  );
  const preparationStatus = (await page.locator('#claim-recovery-status').textContent())?.trim();
  if (!/No transaction has been sent|Original receipt saved/.test(preparationStatus ?? ''))
    throw new Error(`browser ${index + 1}: claim preparation stopped: ${preparationStatus}`);
  const original = claimReceipt(
    JSON.parse(await page.locator('#claim-recovery-receipt').inputValue()),
  );
  assert.equal(original.name, name);
  assert.equal(original.accountAddress, journal.accounts[index]);
  assert.ok(
    proofNetwork[index].publicParameters > 0,
    `browser ${index + 1}: prepared a claim without loading local proof parameters`,
  );
  assert.equal(
    proofNetwork[index].nonGetPublicParameters,
    0,
    `browser ${index + 1}: changed the public parameter request method`,
  );
  assert.equal(
    proofNetwork[index].privateProofRequests,
    0,
    `browser ${index + 1}: sent a private owner-proof request`,
  );
  journal.claims[index] = original;
  journal.phase = `claim-${index + 1}-prepared`;
  save();
  console.log(`browser ${index + 1}: prepared ${name}`);
}

async function prepareClaim(page, index) {
  await reviewQuote(page, index);
  await page.locator('#claim-prepare').click();
  await finishPreparation(page, index);
}

async function reconcileClaim(page, index) {
  const name = names[index];
  const status = page.locator('#claim-recovery-status');
  const deadline = Date.now() + 360_000;
  let latest = '';
  while (Date.now() < deadline) {
    latest = (await status.textContent())?.trim() ?? '';
    if (latest.startsWith('Registered.')) return;
    if (/Registration failed|Name belongs to another account|different account/i.test(latest))
      throw new Error(`${name}: ${latest}`);
    const check = page.locator('#claim-recovery-check');
    if (!(await check.isVisible())) await page.locator('#claim-recovery-details summary').click();
    if ((await check.isVisible()) && (await check.isEnabled())) await check.click();
    await delay(1_500);
  }
  throw new Error(`${name}: original remains unresolved: ${latest}`);
}

async function continueOriginal(page, index) {
  const saved = journal.claims[index];
  if (saved) {
    assert.equal(saved.accountAddress, journal.accounts[index]);
    assert.equal(saved.name, names[index]);
    await page.waitForFunction(
      (name) => document.querySelector('#claim-recovery-name')?.value === name,
      names[index],
      { timeout: 60_000 },
    );
    const raw = await page.locator('#claim-recovery-receipt').inputValue();
    if (raw) {
      const browserOriginal = claimReceipt(JSON.parse(raw));
      assert.deepEqual(browserOriginal, saved, 'The browser and runner originals differ.');
    } else {
      await page
        .locator('#claim-recovery-status')
        .filter({ hasText: /^Registered\. The original claim and current registry record match/ })
        .waitFor({ timeout: 60_000 });
    }
  } else await prepareClaim(page, index);
  const receipt = journal.claims[index];
  const observed = await page.evaluate(
    async ({ path, original }) => {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(original),
      });
      return { status: response.status, body: await response.text() };
    },
    { path: claimStatusPath, original: receipt },
  );
  assert.equal(observed.status, 200, 'The sponsor could not identify the exact original.');
  const sponsor = JSON.parse(observed.body);
  if (sponsor.status === 'prepared') {
    journal.dispatches[index] = 'attempted';
    save();
    await page.locator('#claim-dispatch').click();
    journal.dispatches[index] = 'sent-or-unknown';
    save();
  } else if (sponsor.status === 'sent-or-unknown') {
    journal.dispatches[index] = 'sent-or-unknown';
    save();
  } else throw new Error(`The original sponsor status is ${sponsor.status}.`);
  await reconcileClaim(page, index);
}

try {
  const first = await open(0);
  const second = await open(1);
  // Account creation uses the local account submitter. Keep setup serial.
  await ensureAccount(first, 0);
  await ensureAccount(second, 1);
  assert.notEqual(journal.accounts[0], journal.accounts[1]);
  if (resumeMode === '--verify-completed') {
    for (const [index, page] of pages.entries()) {
      const observed = await page.evaluate(
        async ({ receipt, path }) => {
          const response = await fetch(path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(receipt),
          });
          return { status: response.status, body: await response.json() };
        },
        { receipt: journal.claims[index], path: claimStatusPath },
      );
      assert.deepEqual(observed, { status: 200, body: { status: 'sent-or-unknown' } });
    }
    assert.deepEqual(sends, [0, 0], 'Completed status checks must never dispatch again.');
    journal.completedStatusVerifiedAt = new Date().toISOString();
    save();
    console.log('two-browser completed originals: read-only status PASS after lane turnover');
  } else if (resumeMode === '--resume-failed') {
    await reconcileClaim(first, 0);
    assert.ok(journal.claims[1], 'The failed original must be retained.');
    if (!journal.retry) {
      await second
        .locator('#claim-recovery-status')
        .filter({ hasText: /Registration failed while the sponsor fee succeeded/ })
        .waitFor({ timeout: 60_000 });
      const release = second.locator('#claim-release-failed');
      if (!(await release.isVisible()))
        await second.locator('#claim-recovery-details summary').click();
      await release.click();
      await second
        .locator('#claim-recovery-status')
        .filter({ hasText: /Failed original retained in local history/ })
        .waitFor({ timeout: 90_000 });
      journal.retry = { failedOriginal: journal.claims[1], phase: 'released' };
      journal.phase = 'failed-original-released';
      save();
    }
    assert.ok(['released', 'prepared', 'sent-or-unknown'].includes(journal.retry.phase));
    if (journal.claims[1].transaction.sha256 === journal.retry.failedOriginal.transaction.sha256)
      await prepareClaim(second, 1);
    assert.notEqual(
      journal.claims[1].transaction.sha256,
      journal.retry.failedOriginal.transaction.sha256,
    );
    journal.retry.phase = 'prepared';
    save();
    await continueOriginal(second, 1);
    journal.retry.phase = 'sent-or-unknown';
    save();
    assert.equal(sends[0], 0, 'The confirmed first original must not dispatch again.');
    assert.ok(sends[1] <= 1, 'The retry original was dispatched more than once.');
    journal.phase = 'both-registered-after-retry';
    save();
    console.log(
      `two-browser native retry PASS: ${names.join(' and ')} registered to separate ACCs`,
    );
  } else if (overlap || dropFirstDispatchResponse) {
    await prepareClaim(first, 0);
    await reviewQuote(second, 1);
    await second.locator('#claim-prepare').click();
    await second
      .locator('#claim-recovery-status')
      .filter({ hasText: /Waiting for a safe registry turn/ })
      .waitFor({ timeout: 60_000 });
    assert.equal(
      proofNetwork[1].publicParameters,
      0,
      'The waiting browser loaded owner proof parameters before registry admission.',
    );
    assert.equal(sends[1], 0, 'The waiting browser sent a fee-bearing claim.');
    journal.phase = 'second-waiting-for-registry-turn';
    save();
    await continueOriginal(first, 0);
    if (dropFirstDispatchResponse) {
      // Exact registered reconciliation proves sponsor acceptance even if
      // route.fetch itself times out before exposing the HTTP 202.
      assert.equal(droppedResponses.length, 1, 'Only one response may be lost.');
      assert.equal(droppedResponses[0].browser, 1);
      assert.ok(
        droppedResponses[0].status === 202 || droppedResponses[0].status === 'transport-error',
        'The first dispatch was not forwarded to the sponsor.',
      );
      assert.ok(
        network.some(
          (entry) => entry.browser === 1 && entry.path === claimDispatchPath && entry.failure,
        ),
        'The browser did not observe the lost dispatch response.',
      );
    }
    journal.phase = 'claim-1-registered';
    save();
    await finishPreparation(second, 1);
    await continueOriginal(second, 1);
    assert.notEqual(journal.claims[0].transaction.sha256, journal.claims[1].transaction.sha256);
    assert.deepEqual(sends, [1, 1], 'Each original must dispatch exactly once.');
    journal.dispatchCounts = sends;
    journal.phase = 'both-registered';
    save();
    console.log(
      `two-browser native ${dropFirstDispatchResponse ? 'lost-ack recovery' : 'overlap'} PASS: ${names.join(' and ')} registered`,
    );
  } else {
    // Both browsers stay open, but the registry's root state is mutated once
    // at a time. Parallel proofs can charge a sponsor fee while a claim fails.
    await continueOriginal(first, 0);
    assert.ok(sends[0] <= 1, 'The first original was dispatched more than once.');
    journal.phase = 'claim-1-registered';
    save();
    if (pauseAfterFirst) {
      journal.phase = 'paused-after-first';
      journal.dispatchCounts = sends;
      save();
      console.log(`two-browser native PAUSED after exact first original ${names[0]}`);
    } else {
      await continueOriginal(second, 1);
      assert.notEqual(journal.claims[0].transaction.sha256, journal.claims[1].transaction.sha256);
      for (const [index, page] of pages.entries()) {
        const foreign = journal.claims[1 - index].transaction.sha256;
        assert.equal(
          await page.evaluate(
            (digest) => Object.values(localStorage).some((value) => value.includes(digest)),
            foreign,
          ),
          false,
          `browser ${index + 1}: foreign receipt crossed profiles`,
        );
      }
      assert.ok(sends[1] <= 1, 'The second original was dispatched more than once.');
      journal.dispatchCounts = sends;
      journal.phase = 'both-registered';
      save();
      console.log(`two-browser native PASS: ${names.join(' and ')} registered to separate ACCs`);
    }
  }
  if (!resuming) {
    assert.deepEqual(
      proofNetwork.map((entry) => entry.privateProofRequests),
      [0, 0],
      'The claim flow must not call the retired private proof route.',
    );
    journal.proofNetwork = proofNetwork;
    journal.network = network;
    save();
  }
} catch (error) {
  if (resumeMode !== '--verify-completed') journal.phase = 'stopped-for-reconciliation';
  journal.network = network;
  journal.proofNetwork = proofNetwork;
  journal.lastStatus = await Promise.all(
    pages.map(async (page) => {
      try {
        return (await page.locator('#claim-recovery-status').textContent())?.trim();
      } catch {
        return 'browser closed';
      }
    }),
  );
  save();
  for (const [index, page] of pages.entries()) {
    try {
      await page.screenshot({
        path: join(output, `browser-${index + 1}-stopped.png`),
        fullPage: true,
      });
    } catch {
      /* browser may already have stopped */
    }
  }
  throw error;
} finally {
  await Promise.allSettled(contexts.map((context) => context.close()));
}
