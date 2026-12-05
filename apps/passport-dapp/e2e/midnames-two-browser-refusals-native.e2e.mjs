// Read-only, opt-in refusal check on two already registered local ACCs.
// It never approves an owner operation or dispatches a payment.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fsyncSync,
  openSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { nativeBrowserEngines, openNativeBrowserProfile } from './midnames-native-browser.mjs';

assert.equal(process.env.PASSPORT_MIDNAMES_TWO_BROWSER_REFUSALS_NATIVE, '1');
const profileRoot = resolve(process.argv[2] ?? '');
const receiptPath = resolve(process.argv[3] ?? '');
assert.ok(process.argv[2] && profileRoot === process.argv[2]);
assert.ok(process.argv[3] && receiptPath === process.argv[3]);
assert.equal(statSync(profileRoot).mode & 0o077, 0, 'Profile directory must be private.');
assert.equal(statSync(dirname(receiptPath)).mode & 0o077, 0, 'Receipt directory must be private.');
assert.equal(existsSync(receiptPath), false, 'Do not replace an earlier refusal receipt.');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const tree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], {
  cwd: root,
  encoding: 'utf8',
}).trim();
assert.equal(
  execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }),
  '',
  'Native qualification requires a clean source tree.',
);
const registration = JSON.parse(readFileSync(join(profileRoot, 'two-browser-native.json'), 'utf8'));
const browserEngines = nativeBrowserEngines(registration);
assert.equal(registration.schemaVersion, 1);
assert.match(registration.phase, /^both-registered(?:-after-retry)?$/);
assert.equal(registration.accounts.length, 2);
assert.equal(registration.names.length, 2);
for (const address of registration.accounts) assert.match(address, /^[a-f0-9]{64}$/);
for (const name of registration.names) assert.match(name, /^e2e381[ab]-[0-9a-f]{10}\.night$/);
assert.notEqual(registration.accounts[0], registration.accounts[1]);
assert.notEqual(registration.names[0], registration.names[1]);
const receipt = {
  schemaVersion: 1,
  scope: 'shared-ledger9-two-browser-no-submit-named-night-refusals',
  sourceHead: head,
  sourceTree: tree,
  networkId: 'undeployed',
  profile: `two retained independent mock-passkey ${browserEngines.join(' / ')} profiles`,
  phase: 'preflight',
  cases: [],
};

function save() {
  const fd = openSync(receiptPath, 'wx', 0o600);
  try {
    writeFileSync(fd, JSON.stringify(receipt, null, 2) + '\n');
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

async function open(index) {
  const context = await openNativeBrowserProfile(profileRoot, index, browserEngines);
  try {
    const page = await context.newPage();
    const dialogs = [];
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      void dialog.dismiss();
    });
    await page.goto('http://localhost:5173/?mockPasskey', { waitUntil: 'domcontentloaded' });
    await page
      .locator('#status')
      .filter({ hasText: /^Ready\./ })
      .waitFor({ state: 'attached', timeout: 60_000 });
    await page.locator('#open').click();
    const deadline = Date.now() + 120_000;
    while (
      Date.now() < deadline &&
      !(await page.locator('#account-facts .value[title]').isVisible())
    ) {
      const dialog = page.locator('#ceremony-dialog');
      if (await dialog.isVisible()) {
        const button = page.locator('#ceremony-continue');
        if (await button.isEnabled()) await button.click();
      }
      await delay(250);
    }
    const address = await page
      .locator('#account-facts .value[title]')
      .first()
      .getAttribute('title');
    assert.equal(address, registration.accounts[index], 'A different ACC opened.');
    assert.deepEqual(dialogs, [], 'An unexpected dialog appeared while opening the ACC.');
    await page.waitForFunction(
      () => {
        const row = [...document.querySelectorAll('#account-facts .fact')].find(
          (fact) => fact.querySelector('dt')?.textContent?.trim() === 'NIGHT (Passport ACC)',
        );
        return /^[0-9]+$/.test(row?.querySelector('dd .value')?.textContent?.trim() ?? '');
      },
      undefined,
      { timeout: 90_000 },
    );
    return { context, page, dialogs };
  } catch (error) {
    await context.close();
    throw error;
  }
}

async function balance(page) {
  const value = await page.evaluate(() => {
    const row = [...document.querySelectorAll('#account-facts .fact')].find(
      (fact) => fact.querySelector('dt')?.textContent?.trim() === 'NIGHT (Passport ACC)',
    );
    return row?.querySelector('dd .value')?.textContent?.trim();
  });
  assert.match(value ?? '', /^[0-9]+$/);
  return value;
}

async function journal(page) {
  return page.evaluate(async () => {
    if (
      !(await indexedDB.databases()).some((database) => database.name === 'mn-passport:night-send')
    )
      return '{}';
    const db = await new Promise((ok, fail) => {
      const request = indexedDB.open('mn-passport:night-send');
      request.onsuccess = () => ok(request.result);
      request.onerror = () => fail(request.error);
    });
    try {
      const result = {};
      for (const name of ['active', 'history']) {
        const tx = db.transaction(name, 'readonly');
        const store = tx.objectStore(name);
        const [keys, values] = await Promise.all(
          ['getAllKeys', 'getAll'].map(
            (method) =>
              new Promise((ok, fail) => {
                const request = store[method]();
                request.onsuccess = () => ok(request.result);
                request.onerror = () => fail(request.error);
              }),
          ),
        );
        result[name] = { keys, values };
      }
      return JSON.stringify(result, (_, value) =>
        typeof value === 'bigint'
          ? value.toString()
          : value instanceof Uint8Array
            ? Array.from(value)
            : value,
      );
    } finally {
      db.close();
    }
  });
}

async function showPayment(page) {
  await page.locator('#nav-settings').click();
  await page.locator('#settings-tab-wallets').click();
  await page.locator('#wallet').click();
  await page.locator('#nav-wallet').click();
  await page.locator('#wallet-facts').waitFor({ state: 'visible', timeout: 120_000 });
  await page.waitForFunction(
    () => /DUST\n[1-9][\d,]* of/.test(document.querySelector('#wallet-facts')?.innerText ?? ''),
    undefined,
    { timeout: 120_000 },
  );
  await page.locator('#nav-account').click();
  await page.locator('#account-tab-withdraw').click();
  await page.locator('#sendNamedNight').waitFor({ state: 'visible', timeout: 60_000 });
}

try {
  const firstRecipient = await open(1);
  try {
    receipt.recipientBefore = await balance(firstRecipient.page);
  } finally {
    await firstRecipient.context.close();
  }
  const sender = await open(0);
  try {
    await showPayment(sender.page);
    receipt.senderBefore = await balance(sender.page);
    assert.ok(BigInt(receipt.senderBefore) > 0n);
    const before = await journal(sender.page);
    receipt.journalSha256Before = createHash('sha256').update(before).digest('hex');
    let proofPosts = 0;
    let mutationPosts = 0;
    await sender.context.route('**/*', async (route) => {
      const request = route.request();
      if (request.method() !== 'POST') return route.continue();
      const url = new URL(request.url());
      let payload;
      try {
        payload = request.postDataJSON();
      } catch {
        payload = undefined;
      }
      if (
        url.origin === 'http://127.0.0.1:9944' &&
        url.pathname === '/' &&
        [
          'chain_getBlockHash',
          'chain_getFinalizedHead',
          'chain_getHeader',
          'midnight_contractState',
          'system_chain',
          'system_version',
        ].includes(payload?.method)
      ) {
        return route.continue();
      }
      if (
        url.origin === 'http://127.0.0.1:8088' &&
        url.pathname === '/api/v4/graphql' &&
        /^\s*(?:query\b|\{)/.test(payload?.query ?? '') &&
        !/\bmutation\b/.test(payload.query)
      ) {
        return route.continue();
      }
      if (url.pathname === '/prove') proofPosts++;
      else mutationPosts++;
      await route.abort('failed');
    });
    assert.deepEqual(sender.dialogs, [], 'An unexpected dialog appeared before the refusal cases.');
    const cases = [
      {
        kind: 'absent-name',
        name: `e2e381-absent-${Date.now().toString(16)}.night`,
        amount: '1',
        expected: /This name has no supported Passport ACC contract target/,
      },
      {
        kind: 'self-recipient',
        name: registration.names[0],
        amount: '1',
        expected: /This name resolves to the open Passport ACC/,
      },
      {
        kind: 'insufficient-balance',
        name: registration.names[1],
        amount: String(BigInt(receipt.senderBefore) + 1n),
        expected: /does not hold enough NIGHT for this amount/,
      },
    ];
    for (const entry of cases) {
      await sender.page.locator('#named-night-recipient').fill(entry.name);
      await sender.page.locator('#named-night-amount').fill(entry.amount);
      assert.equal(await sender.page.locator('#sendNamedNight').isEnabled(), true);
      await sender.page.locator('#sendNamedNight').click();
      await sender.page.locator('#status').filter({ hasText: entry.expected }).waitFor({
        state: 'attached',
        timeout: 90_000,
      });
      assert.equal(
        await journal(sender.page),
        before,
        `Payment journal changed during ${entry.kind}.`,
      );
      assert.equal(await balance(sender.page), receipt.senderBefore);
      assert.equal(proofPosts, 0);
      assert.equal(mutationPosts, 0);
      assert.deepEqual(sender.dialogs, []);
      assert.equal(await sender.page.locator('#ceremony-dialog').isVisible(), false);
      receipt.cases.push({
        kind: entry.kind,
        name: entry.name,
        amount: entry.amount,
        status: (await sender.page.locator('#status').textContent())?.trim(),
        journalUnchanged: true,
        ownerDialogs: 0,
        proofPosts: 0,
        mutationPosts: 0,
      });
    }
    receipt.journalSha256After = createHash('sha256')
      .update(await journal(sender.page))
      .digest('hex');
    assert.equal(receipt.journalSha256After, receipt.journalSha256Before);
    receipt.senderAfter = await balance(sender.page);
  } finally {
    await sender.context.close();
  }
  const recipient = await open(1);
  try {
    receipt.recipientAfter = await balance(recipient.page);
  } finally {
    await recipient.context.close();
  }
  assert.equal(receipt.senderAfter, receipt.senderBefore);
  assert.equal(receipt.recipientAfter, receipt.recipientBefore);
  assert.equal(
    execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    head,
  );
  assert.equal(execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }), '');
  receipt.phase = 'passed';
} catch (error) {
  receipt.phase = 'stopped-for-inspection';
  receipt.error = error instanceof Error ? error.message : String(error);
  throw error;
} finally {
  save();
}
console.log(
  JSON.stringify({
    result: 'PASS',
    head,
    cases: receipt.cases.map((entry) => entry.kind),
    balances: [receipt.senderAfter, receipt.recipientAfter],
    receipt: receiptPath,
  }),
);
