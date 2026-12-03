// Synthetic browser routing check: two independent Chrome processes, one
// localhost proxy, and fake sponsors. No ACC proof or claim is submitted.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createClaimLaneProxy } from '../../../examples/midnames-local/claim-lane-proxy.mts';
import { openClaimDispatch } from '../../../examples/midnames-local/claim-dispatch.mts';
import { claimDispatchPath } from '../src/midnames/claim-dispatch.ts';
import {
  claimAdmissionPath,
  claimPreparePath,
  claimQuotePath,
  claimStatusPath,
} from '../src/midnames/claim-preparation-transport.ts';
import { claimReceipt } from '../src/midnames/claim-receipt.ts';
import { claimQuoteDigest } from '../src/midnames/claim-quote.ts';

const root = realpathSync(mkdtempSync(join(tmpdir(), 'passport-claim-browser-lanes-')));
const registryAddress = '12'.repeat(32);
const accounts = ['34'.repeat(32), '56'.repeat(32), '78'.repeat(32)];
const names = ['alice.night', 'bob.night', 'carol.night'];
const upstreams = [];
const browsers = [];
const observations = [];
let proxy;
let pageServer;
let proxyPort;
let ambiguousDispatchLane;

async function listen(server, port = 0, host = '127.0.0.1') {
  server.listen(port, host);
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return address.port;
}

async function close(server) {
  if (!server?.listening) return;
  server.closeAllConnections();
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

function destination(index) {
  return {
    networkId: 'undeployed',
    registryAddress,
    accountAddress: accounts[index],
    name: names[index],
  };
}

function sponsor(id, journalDirectory) {
  const prepared = new Map();
  const dispatched = new Set();
  const archived = new Set();
  return createServer((request, response) => {
    void (async () => {
      assert.equal(request.headers.cookie, undefined, 'The browser cookie reached a wallet host.');
      let raw = '';
      for await (const chunk of request) raw += chunk.toString('utf8');
      const input = JSON.parse(raw);
      observations.push({
        id,
        path: request.url,
        accountAddress: input.accountAddress ?? input.quote?.accountAddress,
      });
      if (request.url === claimQuotePath) {
        const quote = {
          ...input,
          id: randomBytes(32).toString('hex'),
          sponsorAddress: '91'.repeat(32),
          sponsorPaymentAddress: '92'.repeat(32),
          registryPayee: '93'.repeat(32),
          night: '1',
          maximumDust: '100000',
          expiresAt: Date.now() + 240_000,
        };
        writeFileSync(join(journalDirectory, `quote-${quote.id}.json`), JSON.stringify(quote), {
          mode: 0o600,
        });
        response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(quote));
        return;
      }
      if (request.url === claimPreparePath) {
        const bytes = Buffer.from(input.proof, 'hex');
        const receipt = claimReceipt({
          networkId: input.quote.networkId,
          registryAddress: input.quote.registryAddress,
          accountAddress: input.quote.accountAddress,
          name: input.quote.name,
          ownerCommitment: input.ownerCommitment,
          quoteSha256: await claimQuoteDigest(input.quote),
          transaction: {
            identifiers: [`00${input.quote.id}`],
            sha256: createHash('sha256').update(bytes).digest('hex'),
          },
        });
        prepared.set(receipt.transaction.sha256, receipt);
        openClaimDispatch(journalDirectory).retain(bytes, receipt);
        response
          .writeHead(200, { 'content-type': 'application/json' })
          .end(JSON.stringify({ ...receipt, lane: id }));
        return;
      }
      assert.ok(request.url === claimDispatchPath || request.url === claimStatusPath);
      const receipt = claimReceipt(input);
      assert.deepEqual(prepared.get(receipt.transaction.sha256), receipt);
      if (request.url === claimStatusPath) {
        if (
          dispatched.has(receipt.transaction.sha256) &&
          !archived.has(receipt.transaction.sha256)
        ) {
          const archive = join(root, id, `claim-journal-completed-${receipt.transaction.sha256}`);
          renameSync(journalDirectory, archive);
          mkdirSync(journalDirectory, { mode: 0o700 });
          writeFileSync(
            join(archive, 'claim-indexed-success.json'),
            JSON.stringify({ receipt, finalizedHash: 'ab'.repeat(32) }),
            { mode: 0o600 },
          );
          archived.add(receipt.transaction.sha256);
        }
        response.writeHead(200, { 'content-type': 'application/json' }).end(
          JSON.stringify({
            status: dispatched.has(receipt.transaction.sha256) ? 'sent-or-unknown' : 'prepared',
          }),
        );
        return;
      }
      assert.equal(dispatched.has(receipt.transaction.sha256), false, 'Duplicate claim dispatch.');
      dispatched.add(receipt.transaction.sha256);
      writeFileSync(join(journalDirectory, 'claim-dispatch-fence.json'), JSON.stringify(receipt), {
        mode: 0o600,
      });
      response.writeHead(id === ambiguousDispatchLane ? 503 : 202).end();
    })().catch((error) => response.destroy(error));
  });
}

function owner(id) {
  return createServer((_request, response) => response.writeHead(200).end(id));
}

async function browserPage() {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_BIN
      ? { executablePath: process.env.CHROME_BIN }
      : { channel: 'chrome' }),
  });
  browsers.push(browser);
  const context = await browser.newContext();
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      hasPrf: true,
    },
  });
  await page.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded' });
  const credential = await page.evaluate(async () => {
    const bytes = () => crypto.getRandomValues(new Uint8Array(32));
    const result = await navigator.credentials.create({
      publicKey: {
        challenge: bytes(),
        rp: { name: 'Claim lane browser check' },
        user: { id: bytes(), name: 'test-owner', displayName: 'Test owner' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        extensions: { prf: {} },
      },
    });
    if (!result) throw new Error('Virtual credential creation failed.');
    return Array.from(new Uint8Array(result.rawId));
  });
  assert.ok(credential.length > 0);
  return { context, page, credential };
}

async function post(page, path, input) {
  return page.evaluate(
    async ({ path, input }) => {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      });
      const body = await response.text();
      return { status: response.status, body: body ? JSON.parse(body) : undefined };
    },
    { path, input },
  );
}

try {
  const lanes = [];
  for (const id of ['alice', 'bob']) {
    const journalDirectory = join(root, id, 'claim-journal');
    mkdirSync(journalDirectory, { mode: 0o700, recursive: true });
    const sponsorServer = sponsor(id, journalDirectory);
    const ownerServer = owner(id);
    upstreams.push(sponsorServer, ownerServer);
    lanes.push({
      id,
      sponsorPort: await listen(sponsorServer),
      ownerPort: await listen(ownerServer),
      journalDirectory,
    });
  }
  proxy = createClaimLaneProxy(root, registryAddress, lanes);
  proxyPort = await listen(proxy);
  pageServer = createServer((incoming, outgoing) => {
    if (incoming.url === '/') {
      outgoing
        .writeHead(200, { 'content-type': 'text/html' })
        .end('<!doctype html><title>Claim lane browser check</title>');
      return;
    }
    const upstream = httpRequest(
      {
        hostname: '127.0.0.1',
        port: proxyPort,
        path: incoming.url,
        method: incoming.method,
        headers: incoming.headers,
      },
      (response) => {
        outgoing.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(outgoing);
      },
    );
    upstream.on('error', () => outgoing.writeHead(503).end());
    incoming.pipe(upstream);
  });
  await listen(pageServer, 5173, 'localhost');

  const alice = await browserPage();
  const bob = await browserPage();
  const foreignContext = await browsers[1].newContext();
  const foreignPage = await foreignContext.newPage();
  await foreignPage.goto('http://localhost:5173/', { waitUntil: 'domcontentloaded' });
  assert.notDeepEqual(alice.credential, bob.credential);
  const [first, second] = await Promise.all([
    post(alice.page, claimQuotePath, destination(0)),
    post(bob.page, claimQuotePath, destination(1)),
  ]);
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.equal(first.body.accountAddress, accounts[0]);
  assert.equal(second.body.accountAddress, accounts[1]);
  assert.equal(await alice.page.evaluate(() => document.cookie), '');
  assert.equal(await bob.page.evaluate(() => document.cookie), '');
  const aliceCookies = await alice.context.cookies();
  const bobCookies = await bob.context.cookies();
  assert.equal(aliceCookies.length, 1);
  assert.equal(bobCookies.length, 1);
  assert.equal(aliceCookies[0].httpOnly, true);
  assert.notEqual(aliceCookies[0].value, bobCookies[0].value);

  assert.equal((await post(alice.page, claimAdmissionPath, { quote: first.body })).status, 200);
  const queued = await post(bob.page, claimAdmissionPath, { quote: second.body });
  assert.equal(queued.status, 423);
  assert.equal(queued.body.code, 'RegistryTurnBusy');
  assert.equal((await post(bob.page, claimPreparePath, { quote: second.body })).status, 412);
  const firstPrepared = await post(alice.page, claimPreparePath, {
    quote: first.body,
    ownerCommitment: 'a1'.repeat(32),
    proof: '02',
  });
  const firstLane = firstPrepared.body.lane;
  const firstReceipt = claimReceipt(firstPrepared.body);
  ambiguousDispatchLane = firstLane;
  assert.equal((await post(alice.page, claimDispatchPath, firstReceipt)).status, 503);
  assert.deepEqual((await post(alice.page, claimStatusPath, firstReceipt)).body, {
    status: 'sent-or-unknown',
  });
  assert.equal((await post(bob.page, claimAdmissionPath, { quote: second.body })).status, 200);
  const secondPrepared = await post(bob.page, claimPreparePath, {
    quote: second.body,
    ownerCommitment: 'b2'.repeat(32),
    proof: '03',
  });
  const secondLane = secondPrepared.body.lane;
  const secondReceipt = claimReceipt(secondPrepared.body);
  assert.notEqual(firstReceipt.transaction.sha256, secondReceipt.transaction.sha256);
  assert.deepEqual([firstLane, secondLane].sort(), ['alice', 'bob']);
  const assigned = [
    { client: alice, lane: firstLane, destination: destination(0) },
    { client: bob, lane: secondLane, destination: destination(1) },
  ];
  assert.deepEqual(
    observations
      .filter((item) => item.path === claimQuotePath)
      .map(({ id, accountAddress }) => [id, accountAddress])
      .sort(([left], [right]) => left.localeCompare(right)),
    assigned
      .map(({ lane, destination: { accountAddress } }) => [lane, accountAddress])
      .sort(([left], [right]) => left.localeCompare(right)),
  );
  assert.equal((await post(alice.page, claimPreparePath, { quote: second.body })).status, 403);
  assert.equal(
    (await post(foreignPage, claimQuotePath, destination(0))).body.code,
    'ClaimLaneCookieMissing',
  );
  assert.equal(
    (await post(foreignPage, claimQuotePath, destination(2))).status,
    200,
    'An exact archived success frees its sponsor lane for a later account.',
  );
  assert.equal((await post(alice.page, claimStatusPath, secondReceipt)).status, 403);
  assert.equal((await post(foreignPage, claimStatusPath, firstReceipt)).status, 403);
  assert.deepEqual((await post(bob.page, claimStatusPath, secondReceipt)).body, {
    status: 'prepared',
  });
  assert.equal((await post(bob.page, claimDispatchPath, firstReceipt)).status, 403);
  assert.equal((await post(bob.page, claimDispatchPath, secondReceipt)).status, 202);

  await Promise.all([alice.page.reload(), bob.page.reload()]);
  assert.equal(
    await alice.page.evaluate(() => fetch('/owner-claim/context').then((r) => r.status)),
    403,
  );
  assert.equal(
    await bob.page.evaluate(() => fetch('/owner-claim/context').then((r) => r.text())),
    secondLane,
  );

  await close(proxy);
  proxy = createClaimLaneProxy(root, registryAddress, lanes);
  proxyPort = await listen(proxy);
  assert.equal(
    await alice.page.evaluate(() => fetch('/owner-claim/context').then((r) => r.status)),
    403,
  );
  assert.equal(
    await bob.page.evaluate(() => fetch('/owner-claim/context').then((r) => r.text())),
    secondLane,
  );
  assert.deepEqual((await post(alice.page, claimStatusPath, firstReceipt)).body, {
    status: 'sent-or-unknown',
  });
  assert.deepEqual((await post(bob.page, claimStatusPath, secondReceipt)).body, {
    status: 'sent-or-unknown',
  });
  assert.deepEqual(
    observations
      .filter((item) => item.path === claimPreparePath)
      .map(({ id, accountAddress }) => [id, accountAddress])
      .sort(([left], [right]) => left.localeCompare(right)),
    assigned
      .map(({ lane, destination: { accountAddress } }) => [lane, accountAddress])
      .sort(([left], [right]) => left.localeCompare(right)),
  );
  assert.deepEqual(
    observations
      .filter((item) => item.path === claimDispatchPath)
      .map(({ id, accountAddress }) => [id, accountAddress])
      .sort(([left], [right]) => left.localeCompare(right)),
    assigned
      .map(({ lane, destination: { accountAddress } }) => [lane, accountAddress])
      .sort(([left], [right]) => left.localeCompare(right)),
  );
  console.log(
    'claim lane synthetic browser routing: PASS (two Chrome processes, independent quotes, durable serialized owner turns, lost response, reload/restart)',
  );
} finally {
  for (const browser of browsers) await browser.close();
  await close(pageServer);
  await close(proxy);
  for (const server of upstreams) await close(server);
  rmSync(root, { recursive: true, force: true });
}
