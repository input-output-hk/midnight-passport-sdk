// Explicit continuation of the two-browser native claim run. Both ACCs and the
// sender's separate wallet must already be funded on the same local chain.
// One reviewed click creates one original; an interrupted run is read-only.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fsyncSync,
  lstatSync,
  openSync,
  readFileSync,
  readdirSync,
  statSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { nativeBrowserEngines, openNativeBrowserProfile } from './midnames-native-browser.mjs';
import { finalizedUnfencedWithdrawal } from './midnames-payment-proof-gate.mjs';
import {
  claimIsolationLease,
  releaseIsolationLease,
  saveIsolationReceipt,
} from '../../../scripts/qualification/native-isolation-files.mjs';

assert.equal(process.env.PASSPORT_MIDNAMES_TWO_BROWSER_PAYMENT_NATIVE, '1');
const output = resolve(process.argv[2] ?? '');
assert.ok(process.argv[2] && output === process.argv[2], 'Pass an absolute private run directory.');
const mode = process.argv[3];
assert.ok(
  mode === '--send' || mode === '--send-interrupted' || mode === '--verify',
  'Choose --send, --send-interrupted, or --verify.',
);
const sending = mode !== '--verify';
const interruptDeposit = mode === '--send-interrupted';
const runId = process.argv[4];
assert.match(runId ?? '', /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/);
assert.notEqual(runId, 'native', 'The legacy receipt name is reserved.');
assert.equal(statSync(output).mode & 0o077, 0, 'Run directory must be private.');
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
const registration = JSON.parse(readFileSync(join(output, 'two-browser-native.json'), 'utf8'));
const browserEngines = nativeBrowserEngines(registration);
assert.equal(registration.schemaVersion, 1);
assert.match(registration.phase, /^both-registered(?:-after-retry)?$/);
assert.equal(registration.accounts.length, 2);
assert.equal(registration.names.length, 2);
for (const address of registration.accounts) assert.match(address, /^[a-f0-9]{64}$/);
for (const name of registration.names) assert.match(name, /^e2e381[ab]-[0-9a-f]{10}\.night$/);
assert.equal(registration.claims.length, 2);
const registryAddress = registration.claims[0].registryAddress;
assert.match(registryAddress, /^[a-f0-9]{64}$/);
for (let index = 0; index < 2; index++) {
  assert.equal(registration.claims[index].registryAddress, registryAddress);
  assert.equal(registration.claims[index].accountAddress, registration.accounts[index]);
  assert.equal(registration.claims[index].name, registration.names[index]);
}
const receiptPath = join(output, 'two-browser-payment-' + runId + '.json');
const lockPath = join(output, 'two-browser-payment-native.lock');
assert.equal(
  existsSync(receiptPath),
  mode === '--verify',
  'A saved payment original must not be sent again or silently replaced.',
);
if (sending) {
  for (const file of readdirSync(output)) {
    if (!/^two-browser-payment-(?:native|[a-z0-9-]+)\.json$/.test(file)) continue;
    const previous = JSON.parse(readFileSync(join(output, file), 'utf8'));
    if (previous.phase === 'reconciled-pre-click') {
      const failedBytes = readFileSync(join(output, `${file}.failed`));
      const failed = JSON.parse(failedBytes);
      assert.equal(failed.phase, 'stopped-for-reconciliation');
      assert.equal(previous.reconciliation?.kind, 'no-payment-click');
      assert.equal(previous.reconciliation?.lockReleased, true);
      assert.equal(
        previous.reconciliation?.failedReceiptSha256,
        createHash('sha256').update(failedBytes).digest('hex'),
      );
      assert.equal(previous.runId, failed.runId);
      assert.equal(previous.sourceHead, failed.sourceHead);
      assert.equal(previous.sourceTree, failed.sourceTree);
      assert.deepEqual(previous.accounts, failed.accounts);
      assert.deepEqual(previous.names, failed.names);
      assert.deepEqual(previous.browserEngines, failed.browserEngines);
      for (const recorded of [failed, previous]) {
        assert.equal(recorded.clicks, 0);
        assert.equal(recorded.review, undefined);
        assert.equal(recorded.payment, undefined);
      }
      continue;
    }
    assert.equal(previous.phase, 'completed', 'An earlier payment run needs reconciliation.');
  }
}
const receipt =
  mode === '--verify'
    ? JSON.parse(readFileSync(receiptPath, 'utf8'))
    : {
        schemaVersion: 1,
        phase: 'preflight',
        sourceHead: head,
        sourceTree: tree,
        runId,
        networkId: 'undeployed',
        accounts: registration.accounts,
        names: registration.names,
        browserEngines,
        amount: '1',
        scenario: interruptDeposit ? 'deposit-proof-interruption' : 'ordinary',
        clicks: 0,
      };
assert.equal(receipt.sourceHead, head);
assert.equal(receipt.sourceTree, tree);
assert.equal(receipt.runId, runId);
assert.deepEqual(receipt.accounts, registration.accounts);
assert.deepEqual(receipt.names, registration.names);
assert.deepEqual(receipt.browserEngines ?? ['chromium', 'chromium'], browserEngines);
assert.equal(receipt.amount, '1');
if (mode === '--verify') assert.equal(receipt.phase, 'completed');
const lockOwner = {
  runId,
  pid: process.pid,
  project: 'passport-two-browser-payment',
  root: output,
};
let lockPin;
if (sending) {
  // This exclusive, retained claim closes the existsSync/rename race across
  // processes and all run IDs. Never release it after an uncertain click.
  claimIsolationLease(lockPath, lockOwner);
  const stat = lstatSync(lockPath);
  lockPin = {
    dev: stat.dev,
    ino: stat.ino,
    sha256: createHash('sha256').update(readFileSync(lockPath)).digest('hex'),
  };
  const directory = openSync(output, 'r');
  try {
    fsyncSync(directory);
  } finally {
    closeSync(directory);
  }
  saveIsolationReceipt(receiptPath, receipt);
}
const origin = 'http://localhost:5173';

/** A native runner may accept only the exact payment it is about to submit. */
function reviewedPayment(message, balance) {
  const parts = message.split('\n\n');
  if (
    parts.length !== 3 ||
    parts[0] !== 'Send NIGHT to a Passport name?' ||
    parts[2] !==
      'The ACC signs withdrawal to the bridge. This app checks the named destination and deposits that exact output into the recipient ACC. The two legs can finish at different times.'
  )
    return undefined;
  const rows = parts[1].split('\n').map((line) => {
    const separator = line.indexOf(': ');
    return separator > 0 ? [line.slice(0, separator), line.slice(separator + 2)] : [];
  });
  const labels = [
    'Name',
    'Network',
    'Source binding',
    'Recipient binding',
    'Registry',
    'Source Passport ACC',
    'Recipient Passport ACC',
    'Device wallet bridge',
    'Amount',
    'Fresh source balance',
    'Operations',
    'Request',
  ];
  if (rows.length !== labels.length || rows.some((row, index) => row[0] !== labels[index]))
    return undefined;
  const fields = Object.fromEntries(rows);
  if (
    fields.Name !== registration.names[1] ||
    fields.Network !== 'undeployed' ||
    fields['Source binding'] !==
      'acc-s3r1.1-zkir036 (local candidate 590d3c97db7fce05d5ea85a9bf37c82b7032c498703a2807276ca7ae0ca52e5f)' ||
    fields['Recipient binding'] !== 'acc-s3r1.1-zkir036' ||
    fields.Registry !== registryAddress ||
    fields['Source Passport ACC'] !== registration.accounts[0] ||
    fields['Recipient Passport ACC'] !== registration.accounts[1] ||
    !/^[a-f0-9]{64}$/.test(fields['Device wallet bridge']) ||
    fields.Amount !== '1 NIGHT smallest units' ||
    fields['Fresh source balance'] !== `${balance} NIGHT smallest units` ||
    fields.Operations !== 'withdraw_unshielded_with_jubjub → deposit_unshielded' ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(fields.Request)
  )
    return undefined;
  return fields.Request;
}

function reviewedOriginalDeposit(message, requestId, withdrawal) {
  return (
    message ===
    `Original ${requestId}: 1 NIGHT smallest units reviewed for ${registration.names[1]}; original ACC ${registration.accounts[1]} via midnames:${registryAddress}. The current name status may differ. Withdrawal ${withdrawal} is retained. Check its original finality first; only a successful withdrawal can fund its original deposit. Do not withdraw again.\n\nCheck only these original legs now?`
  );
}

async function open(index) {
  const context = await openNativeBrowserProfile(output, index, browserEngines);
  try {
    const page = await context.newPage();
    const dialogs = [];
    let expectedConfirm;
    page.on('dialog', (dialog) => {
      const message = dialog.message();
      let approved = false;
      try {
        approved =
          dialog.type() === 'confirm' && expectedConfirm !== undefined && expectedConfirm(message);
      } catch {
        approved = false;
      }
      dialogs.push({
        type: dialog.type(),
        approved,
        sha256: createHash('sha256').update(message).digest('hex'),
      });
      expectedConfirm = undefined;
      void (approved ? dialog.accept() : dialog.dismiss());
    });
    await page.goto(origin + '/?mockPasskey', { waitUntil: 'domcontentloaded' });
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
    assert.equal(address, registration.accounts[index], 'A different ACC opened in the browser.');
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
    return {
      context,
      page,
      dialogs,
      approveOneConfirm(check) {
        assert.deepEqual(dialogs, [], 'A browser dialog appeared before the reviewed action.');
        assert.equal(expectedConfirm, undefined, 'A review is already armed.');
        expectedConfirm = check;
      },
    };
  } catch (error) {
    await context.close();
    throw error;
  }
}

async function balance(page) {
  const text = await page.evaluate(() => {
    const row = [...document.querySelectorAll('#account-facts .fact')].find(
      (fact) => fact.querySelector('dt')?.textContent?.trim() === 'NIGHT (Passport ACC)',
    );
    return row?.querySelector('dd .value')?.textContent?.trim();
  });
  assert.match(text ?? '', /^[0-9]+$/);
  return BigInt(text);
}

async function journal(page) {
  return page.evaluate(async () => {
    const databases = await indexedDB.databases();
    if (!databases.some((database) => database.name === 'mn-passport:night-send'))
      return { active: [], history: [] };
    const db = await new Promise((ok, fail) => {
      const request = indexedDB.open('mn-passport:night-send');
      request.onsuccess = () => ok(request.result);
      request.onerror = () => fail(request.error);
    });
    try {
      if (!db.objectStoreNames.contains('active') || !db.objectStoreNames.contains('history'))
        throw new Error('NIGHT payment journal stores are missing.');
      const result = {};
      for (const store of ['active', 'history']) {
        const tx = db.transaction(store, 'readonly');
        const rows = await new Promise((ok, fail) => {
          const request = tx.objectStore(store).getAll();
          request.onsuccess = () => ok(request.result);
          request.onerror = () => fail(request.error);
        });
        result[store] = rows.map((row) => ({
          requestId: row.intent?.requestId ?? null,
          source: row.intent?.source ?? null,
          target: row.intent?.target ?? null,
          name: row.intent?.name ?? null,
          amount: row.intent?.amount ?? null,
          reason: row.reason ?? null,
          ownerStartedAt: row.ownerStartedAt ?? null,
          withdrawal: row.withdrawal?.hash ?? null,
          deposit: row.deposit?.hash ?? null,
        }));
      }
      return result;
    } finally {
      db.close();
    }
  });
}

function sortedActive(rows) {
  return [...rows].sort((left, right) => left.requestId.localeCompare(right.requestId));
}

async function canonicalTransaction(hash) {
  assert.match(hash, /^[a-f0-9]{64}$/);
  const query =
    'query($offset:TransactionOffset!){transactions(offset:$offset){hash block{hash height} ... on RegularTransaction{transactionResult{status}}}}';
  const response = await fetch('http://127.0.0.1:8088/api/v4/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables: { offset: { hash } } }),
    signal: AbortSignal.timeout(8_000),
  });
  assert.equal(response.status, 200);
  const rows = (await response.json()).data?.transactions;
  const row = rows?.[0];
  assert.equal(row?.hash, hash);
  assert.equal(row?.transactionResult?.status, 'SUCCESS');
  assert.match(row.block.hash, /^[a-f0-9]{64}$/);
  assert.ok(Number.isSafeInteger(row.block.height) && row.block.height > 0);
  const rpc = async (method, params = []) => {
    const reply = await fetch('http://127.0.0.1:9944', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(8_000),
    });
    assert.equal(reply.status, 200);
    const body = await reply.json();
    assert.equal(body.error, undefined);
    return body.result;
  };
  const tip = await rpc('chain_getFinalizedHead');
  const header = await rpc('chain_getHeader', [tip]);
  assert.ok(BigInt(header.number) >= BigInt(row.block.height));
  assert.equal(await rpc('chain_getBlockHash', [row.block.height]), '0x' + row.block.hash);
  return row.block;
}

async function showSenderPayment(page) {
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

async function waitPaymentOutcome(page, dialogs, allowFailure = false) {
  const deadline = Date.now() + 660_000;
  let status = '';
  while (Date.now() < deadline) {
    assert.ok(
      dialogs.every((entry) => entry.approved),
      'An unexpected browser dialog was refused.',
    );
    const dialog = page.locator('#ceremony-dialog');
    if (await dialog.isVisible()) {
      const button = page.locator('#ceremony-continue');
      if (await button.isEnabled()) await button.click();
    }
    status = (await page.locator('#status').textContent())?.trim() ?? '';
    if (/Both original NIGHT payment legs finalized/.test(status)) return 'completed';
    if (/outcome unknown|failed|refused/i.test(status) && !(await dialog.isVisible())) {
      if (allowFailure) return 'failed';
      throw new Error('Named payment unsettled: ' + status);
    }
    await delay(1_000);
  }
  throw new Error('Named payment result timed out: ' + status);
}

async function recordCompletedPayment(page) {
  const rows = await journal(page);
  assert.deepEqual(
    rows.active.filter((row) => row.source === receipt.accounts[0]),
    [],
  );
  const newRows = rows.history.filter((row) => !receipt.priorRequestIds.includes(row.requestId));
  assert.equal(newRows.length, 1, 'Expected one new completed original.');
  const payment = newRows[0];
  assert.equal(payment.source, receipt.accounts[0]);
  assert.equal(payment.target, receipt.accounts[1]);
  assert.equal(payment.name, receipt.names[1]);
  assert.equal(payment.amount, '1');
  assert.equal(payment.requestId, receipt.review.requestId);
  assert.match(payment.withdrawal, /^[a-f0-9]{64}$/);
  assert.match(payment.deposit, /^[a-f0-9]{64}$/);
  assert.notEqual(payment.withdrawal, payment.deposit);
  if (receipt.interruption) assert.equal(payment.withdrawal, receipt.interruption.withdrawal);
  receipt.payment = {
    requestId: payment.requestId,
    withdrawal: payment.withdrawal,
    deposit: payment.deposit,
  };
  receipt.phase = 'legs-finalized';
  saveIsolationReceipt(receiptPath, receipt);
}

async function verify() {
  const reopened = [];
  for (let index = 0; index < 2; index++) {
    const { context, page, dialogs } = await open(index);
    try {
      reopened.push(String(await balance(page)));
      if (index === 0) {
        const rows = await journal(page);
        assert.deepEqual(
          rows.active.filter((row) => row.source === receipt.accounts[0]),
          [],
        );
        const match = rows.history.filter((row) => row.requestId === receipt.payment.requestId);
        assert.equal(match.length, 1);
        assert.deepEqual(
          [match[0].withdrawal, match[0].deposit],
          [receipt.payment.withdrawal, receipt.payment.deposit],
        );
      } else {
        const rows = await journal(page);
        assert.deepEqual(
          sortedActive(rows.active),
          receipt.recipientActiveBefore,
          'The recipient browser changed an unrelated original.',
        );
      }
      assert.deepEqual(dialogs, [], 'An unexpected dialog appeared during read-only verification.');
    } finally {
      await context.close();
    }
  }
  assert.equal(BigInt(reopened[0]), BigInt(receipt.before[0]) - 1n);
  assert.equal(BigInt(reopened[1]), BigInt(receipt.before[1]) + 1n);
  const blocks = {
    withdrawal: await canonicalTransaction(receipt.payment.withdrawal),
    deposit: await canonicalTransaction(receipt.payment.deposit),
  };
  if (sending) {
    receipt.after = reopened;
    receipt.blocks = blocks;
    receipt.phase = 'completed';
    receipt.verifiedAt = new Date().toISOString();
    saveIsolationReceipt(receiptPath, receipt);
  } else {
    assert.deepEqual(reopened, receipt.after);
    assert.deepEqual(blocks, receipt.blocks);
  }
  console.log(JSON.stringify({ result: 'PASS', head, before: receipt.before, after: reopened }));
}

if (sending) {
  try {
    const before = [];
    for (let index = 0; index < 2; index++) {
      const { context, page, dialogs } = await open(index);
      try {
        before.push(String(await balance(page)));
        if (index === 0) {
          const rows = await journal(page);
          assert.deepEqual(
            rows.active.filter((row) => row.source === receipt.accounts[0]),
            [],
          );
          receipt.priorRequestIds = rows.history.map((row) => row.requestId);
        } else {
          const rows = await journal(page);
          receipt.recipientActiveBefore = sortedActive(rows.active);
        }
        assert.deepEqual(dialogs, [], 'An unexpected dialog appeared during payment preflight.');
      } finally {
        await context.close();
      }
    }
    assert.ok(BigInt(before[0]) >= 1n);
    receipt.before = before;
    receipt.phase = 'ready';
    saveIsolationReceipt(receiptPath, receipt);
    const sender = await open(0);
    const { context, page } = sender;
    let blockedDepositProofs = 0;
    try {
      if (interruptDeposit)
        await context.route('http://127.0.0.1:16320/prove', async (route) => {
          if (route.request().method() !== 'POST') return route.continue();
          const block = await finalizedUnfencedWithdrawal(
            async () =>
              (await journal(page)).active.find((row) => row.source === receipt.accounts[0]),
            canonicalTransaction,
          );
          if (block) {
            blockedDepositProofs++;
            await route.abort('failed');
          } else await route.continue();
        });
      await showSenderPayment(page);
      await page.locator('#named-night-recipient').fill(receipt.names[1]);
      await page.locator('#named-night-amount').fill('1');
      assert.equal(await page.locator('#sendNamedNight').isEnabled(), true);
      receipt.phase = 'clicked-or-unknown';
      receipt.clicks = 1;
      saveIsolationReceipt(receiptPath, receipt);
      sender.approveOneConfirm((message) => {
        const requestId = reviewedPayment(message, receipt.before[0]);
        if (!requestId) return false;
        receipt.review = {
          requestId,
          sha256: createHash('sha256').update(message).digest('hex'),
        };
        saveIsolationReceipt(receiptPath, receipt);
        return true;
      });
      await page.locator('#sendNamedNight').click();
      const outcome = await waitPaymentOutcome(page, sender.dialogs, interruptDeposit);
      assert.deepEqual(sender.dialogs, [
        { type: 'confirm', approved: true, sha256: receipt.review.sha256 },
      ]);
      if (interruptDeposit) {
        assert.equal(outcome, 'failed', 'The deposit proof interruption did not occur.');
        assert.ok(blockedDepositProofs > 0, 'No finalized-withdrawal deposit proof was blocked.');
        const rows = await journal(page);
        const active = rows.active.filter((row) => row.source === receipt.accounts[0]);
        assert.equal(active.length, 1);
        assert.equal(active[0].requestId, receipt.review.requestId);
        assert.match(active[0].withdrawal, /^[a-f0-9]{64}$/);
        assert.equal(active[0].deposit, null);
        assert.ok(!receipt.priorRequestIds.includes(active[0].requestId));
        receipt.interruption = {
          requestId: active[0].requestId,
          withdrawal: active[0].withdrawal,
          block: await canonicalTransaction(active[0].withdrawal),
          blockedDepositProofs,
        };
        receipt.phase = 'withdrawal-finalized-deposit-unfenced';
        saveIsolationReceipt(receiptPath, receipt);
      } else {
        assert.equal(outcome, 'completed');
        await recordCompletedPayment(page);
      }
    } finally {
      await context.close();
    }
    if (interruptDeposit) {
      const recipient = await open(1);
      try {
        assert.equal(String(await balance(recipient.page)), receipt.before[1]);
      } finally {
        await recipient.context.close();
      }
      const resumed = await open(0);
      try {
        assert.equal(String(await balance(resumed.page)), String(BigInt(receipt.before[0]) - 1n));
        const rows = await journal(resumed.page);
        const active = rows.active.filter((row) => row.source === receipt.accounts[0]);
        assert.equal(active.length, 1);
        assert.equal(active[0].requestId, receipt.interruption.requestId);
        assert.equal(active[0].withdrawal, receipt.interruption.withdrawal);
        assert.equal(active[0].deposit, null);
        await showSenderPayment(resumed.page);
        await resumed.page
          .locator('#sendNamedNight')
          .filter({ hasText: 'Resume original NIGHT payment' })
          .waitFor({ state: 'visible', timeout: 60_000 });
        assert.equal(
          await resumed.page.locator('#named-night-recipient').inputValue(),
          receipt.names[1],
        );
        assert.equal(await resumed.page.locator('#named-night-amount').inputValue(), '1');
        receipt.phase = 'recovery-clicked-or-unknown';
        receipt.resumeClicks = 1;
        saveIsolationReceipt(receiptPath, receipt);
        resumed.approveOneConfirm((message) => {
          if (
            !reviewedOriginalDeposit(
              message,
              receipt.interruption.requestId,
              receipt.interruption.withdrawal,
            )
          )
            return false;
          receipt.recoveryReviewSha256 = createHash('sha256').update(message).digest('hex');
          saveIsolationReceipt(receiptPath, receipt);
          return true;
        });
        await resumed.page.locator('#sendNamedNight').click();
        assert.equal(await waitPaymentOutcome(resumed.page, resumed.dialogs), 'completed');
        assert.deepEqual(resumed.dialogs, [
          { type: 'confirm', approved: true, sha256: receipt.recoveryReviewSha256 },
        ]);
        await recordCompletedPayment(resumed.page);
      } finally {
        await resumed.context.close();
      }
    }
    await verify();
    assert.equal(
      execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
      head,
    );
    assert.equal(
      execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }),
      '',
    );
    releaseIsolationLease(lockPath, lockOwner, true, lockPin);
  } catch (error) {
    if (receipt.phase !== 'completed') receipt.phase = 'stopped-for-reconciliation';
    receipt.error = error instanceof Error ? error.message : String(error);
    saveIsolationReceipt(receiptPath, receipt);
    throw error;
  }
} else await verify();
assert.equal(
  execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  head,
);
assert.equal(execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }), '');
