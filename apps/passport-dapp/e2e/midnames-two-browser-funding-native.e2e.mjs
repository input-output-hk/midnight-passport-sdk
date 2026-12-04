// Opt-in shared Ledger 9 acceptance after the two-browser name runner.
// Two independent mock-passkey profiles fund their ACCs through the page, one
// at a time. Every click and sponsor original is durably recorded before reuse.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import {
  claimIsolationLease,
  releaseIsolationLease,
  saveIsolationReceipt,
} from '../../../scripts/qualification/native-isolation-files.mjs';

assert.equal(process.env.PASSPORT_MIDNAMES_TWO_BROWSER_FUNDING_NATIVE, '1');
const output = resolve(process.argv[2] ?? '');
const mode = process.argv[3];
const runId = process.argv[4];
assert.ok(process.argv[2] && output === process.argv[2], 'Pass an absolute private run directory.');
assert.ok(mode === '--fund' || mode === '--verify', 'Choose --fund or --verify.');
assert.match(runId ?? '', /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/);
assert.equal(statSync(output).mode & 0o077, 0, 'Run directory must be private.');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
assert.equal(
  execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }),
  '',
  'Native qualification requires a clean source tree.',
);
const registration = JSON.parse(readFileSync(join(output, 'two-browser-native.json'), 'utf8'));
assert.equal(registration.schemaVersion, 1);
assert.match(registration.phase, /^both-registered(?:-after-retry)?$/);
assert.equal(registration.accounts.length, 2);
assert.equal(registration.names.length, 2);
for (const address of registration.accounts) assert.match(address, /^[a-f0-9]{64}$/);
const receiptPath = join(output, `two-browser-funding-${runId}.json`);
const lockPath = join(output, 'two-browser-funding-native.lock');
assert.equal(existsSync(receiptPath), mode === '--verify', 'Preserve the original funding run.');
const origin = 'http://localhost:5173';
const service = 'http://127.0.0.1:8787';
const color = '00'.repeat(32);
const chrome =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const owner = { runId, pid: process.pid, project: 'passport-two-browser-funding', root: output };
const receipt =
  mode === '--verify'
    ? JSON.parse(readFileSync(receiptPath, 'utf8'))
    : {
        schemaVersion: 1,
        sourceHead: head,
        networkId: 'undeployed',
        indexerApi: 'v4',
        runId,
        accounts: registration.accounts,
        names: registration.names,
        phase: 'preflight',
        lanes: [],
      };
assert.equal(receipt.sourceHead, head);
assert.deepEqual(receipt.accounts, registration.accounts);
assert.deepEqual(receipt.names, registration.names);
assert.equal(receipt.runId, runId);

function save() {
  saveIsolationReceipt(receiptPath, receipt);
}

async function json(url, init) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(35_000) });
  assert.equal(response.status, 200, `Read failed at ${new URL(url).pathname}`);
  return response.json();
}

async function funding(address) {
  const body = await json(`${service}/v1/demo/funding?accountAddress=${address}`);
  assert.equal(body.accountAddress, address);
  assert.match(body.balances?.night ?? '', /^\d+$/);
  const asset = body.assets?.find((row) => row.color === color);
  assert.ok(asset);
  assert.match(asset.amount, /^[1-9]\d*$/);
  return { balance: body.balances.night, amount: asset.amount, availability: asset.availability };
}

async function availableFunding(address, deadline) {
  while (Date.now() < deadline) {
    try {
      const observed = await funding(address);
      if (observed.availability === 'available') return observed;
    } catch {
      // Only a GET failed. No original is created while waiting for inventory.
    }
    await delay(5000);
  }
  throw new Error('Strict funding inventory stayed unavailable; no funding click was made.');
}

async function original(requestId, address) {
  assert.match(requestId, /^[0-9a-f-]{36}$/);
  return json(`${service}/v1/demo/funding/${requestId}?accountAddress=${address}`);
}

function sponsorPid() {
  const found = execFileSync('lsof', ['-nP', '-t', '-iTCP:18789', '-sTCP:LISTEN'], {
    encoding: 'utf8',
  })
    .trim()
    .split('\n');
  assert.equal(found.length, 1, 'Expected exactly one running funding sponsor.');
  assert.match(found[0], /^[1-9]\d*$/);
  return Number(found[0]);
}

async function canonical(kind, offset) {
  const query =
    'query($offset:TransactionOffset!){transactions(offset:$offset){hash block{hash height} ... on RegularTransaction{identifiers transactionResult{status}}}}';
  const body = await json('http://127.0.0.1:8088/api/v4/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables: { offset } }),
  });
  assert.equal(body.errors, undefined);
  const row = body.data?.transactions?.[0];
  assert.match(row?.hash ?? '', /^[a-f0-9]{64}$/);
  assert.equal(row.transactionResult?.status, 'SUCCESS');
  assert.match(row.block?.hash ?? '', /^[a-f0-9]{64}$/);
  assert.ok(Number.isSafeInteger(row.block.height) && row.block.height > 0);
  if (offset.hash) assert.equal(row.hash, offset.hash);
  if (offset.identifier) assert.ok(row.identifiers?.includes(offset.identifier));
  const rpc = async (method, params = []) => {
    const body = await json('http://127.0.0.1:9944', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    });
    assert.equal(body.error, undefined);
    return body.result;
  };
  const tip = await rpc('chain_getFinalizedHead');
  const header = await rpc('chain_getHeader', [tip]);
  assert.ok(BigInt(header.number) >= BigInt(row.block.height));
  assert.equal(await rpc('chain_getBlockHash', [row.block.height]), `0x${row.block.hash}`);
  return { kind, hash: row.hash, block: row.block, status: 'SUCCESS' };
}

async function open(index) {
  const context = await chromium.launchPersistentContext(join(output, `chrome-${index + 1}`), {
    executablePath: chrome,
    headless: true,
  });
  try {
    const page = await context.newPage();
    await page.goto(`${origin}/?mockPasskey`, { waitUntil: 'domcontentloaded' });
    await page
      .locator('#status')
      .filter({ hasText: /^Ready\./ })
      .waitFor({ timeout: 60_000 });
    await page.locator('#open').click();
    const deadline = Date.now() + 150_000;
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
    assert.equal(
      await page.locator('#account-facts .value[title]').first().getAttribute('title'),
      registration.accounts[index],
      'A different ACC opened in the saved browser.',
    );
    return { context, page };
  } catch (error) {
    await context.close();
    throw error;
  }
}

async function runLane(index) {
  const address = registration.accounts[index];
  const before = await availableFunding(address, Date.now() + 300_000);
  assert.equal(sponsorPid(), receipt.sponsorPid, 'The funding sponsor restarted.');
  const lane = {
    browser: index + 1,
    accountAddress: address,
    before: before.balance,
    amount: before.amount,
    fundClicks: 0,
    requests: [],
    inventory: [],
    phase: 'opening',
  };
  receipt.lanes.push(lane);
  save();
  const { context, page } = await open(index);
  try {
    page.on('request', (request) => {
      if (request.method() !== 'POST' || new URL(request.url()).pathname !== '/v1/demo/funding')
        return;
      const body = request.postDataJSON();
      lane.requests.push({
        requestId: body.requestId,
        accountAddress: body.accountAddress,
        color: body.color,
      });
      lane.phase = 'original-observed';
      save();
    });
    await page.locator('#account-tab-deposit').click();
    await page.locator('#fund').waitFor({ state: 'visible', timeout: 90_000 });
    await page.waitForFunction(() => !document.querySelector('#fund')?.disabled, undefined, {
      timeout: 120_000,
    });
    await page.locator('#fund-asset').selectOption(color);
    lane.phase = 'reviewed';
    save();
    lane.fundClicks = 1;
    lane.phase = 'click-attempted';
    save();
    await page.locator('#fund').click();
    const requestDeadline = Date.now() + 30_000;
    while (Date.now() < requestDeadline && lane.requests.length === 0) await delay(250);
    assert.equal(lane.requests.length, 1, 'Keep the original; never click Fund again.');
    const request = lane.requests[0];
    assert.equal(request.accountAddress, address);
    assert.equal(request.color, color);
    let completed;
    for (let attempt = 0; attempt < 120; attempt++) {
      let status;
      try {
        status = await original(request.requestId, address);
      } catch {
        lane.statusReadFailures = (lane.statusReadFailures ?? 0) + 1;
        save();
        await delay(4000);
        continue;
      }
      if (status.state === 'complete') {
        completed = status.result;
        break;
      }
      if (status.state === 'released')
        throw new Error('Original released; inspect its no-submit record.');
      await delay(4000);
    }
    if (!completed) throw new Error('Original unresolved at deadline; preserve its request ID.');
    assert.equal(completed.requestId, request.requestId);
    assert.equal(
      completed.creditedBalance,
      (BigInt(before.balance) + BigInt(before.amount)).toString(),
    );
    lane.result = completed;
    lane.phase = 'original-complete';
    save();
    const after = await funding(address);
    assert.equal(BigInt(after.balance), BigInt(before.balance) + BigInt(before.amount));
    lane.after = after.balance;
    save();
    const deadline = Date.now() + 300_000;
    while (Date.now() < deadline) {
      const observation = await funding(address);
      lane.inventory.push({ at: new Date().toISOString(), availability: observation.availability });
      save();
      if (observation.availability === 'available') break;
      await delay(5000);
    }
    assert.equal(lane.inventory.at(-1)?.availability, 'available');
    assert.equal(lane.requests.length, 1, 'A second funding POST was observed.');
    assert.equal(sponsorPid(), receipt.sponsorPid, 'The funding sponsor restarted.');
    lane.transactions = [
      await canonical('preparation', { identifier: completed.preparationTxId }),
      await canonical('deposit', { hash: completed.txId }),
    ];
    assert.ok(lane.transactions[0].block.height <= lane.transactions[1].block.height);
    lane.phase = 'complete';
    save();
  } finally {
    await context.close();
  }
}

if (mode === '--fund') {
  for (const file of readdirSync(output)) {
    if (!/^two-browser-funding-[a-z0-9-]+\.json$/.test(file)) continue;
    const previous = JSON.parse(readFileSync(join(output, file), 'utf8'));
    assert.equal(previous.phase, 'complete', 'An earlier funding original needs reconciliation.');
  }
  assert.equal(existsSync(lockPath), false, 'Another funding run owns the private profiles.');
  claimIsolationLease(lockPath, owner);
  const stat = lstatSync(lockPath);
  const pin = {
    dev: stat.dev,
    ino: stat.ino,
    sha256: createHash('sha256').update(readFileSync(lockPath)).digest('hex'),
  };
  receipt.sponsorPid = sponsorPid();
  save();
  try {
    await runLane(0);
    await runLane(1);
    receipt.phase = 'complete';
    save();
    releaseIsolationLease(lockPath, owner, true, pin);
  } catch (error) {
    receipt.phase = 'stopped-for-reconciliation';
    receipt.error = error instanceof Error ? error.message : String(error);
    save();
    throw error;
  }
} else {
  assert.equal(receipt.phase, 'complete');
  assert.equal(receipt.lanes.length, 2);
  for (const lane of receipt.lanes) {
    assert.equal(lane.phase, 'complete');
    assert.equal(lane.fundClicks, 1);
    assert.equal(lane.requests.length, 1);
    assert.equal(lane.requests[0].requestId, lane.result.requestId);
    assert.equal(BigInt(lane.after), BigInt(lane.before) + BigInt(lane.amount));
    assert.equal((await original(lane.result.requestId, lane.accountAddress)).state, 'complete');
    assert.deepEqual(
      [
        await canonical('preparation', { identifier: lane.result.preparationTxId }),
        await canonical('deposit', { hash: lane.result.txId }),
      ],
      lane.transactions,
    );
  }
}
console.log(
  JSON.stringify({
    result: 'PASS',
    mode,
    runId,
    balances: receipt.lanes.map((lane) => ({ before: lane.before, after: lane.after })),
    receiptSha256: createHash('sha256').update(readFileSync(receiptPath)).digest('hex'),
  }),
);
