import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkdtempSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer, request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createClaimLaneRouting } from '../../../examples/midnames-local/claim-lane-routing.mts';
import {
  claimAdmissionPath,
  claimQuotePath,
  claimPreparedPath,
  claimStatusPath,
} from '../src/midnames/claim-preparation-transport.ts';
import { createClaimLaneProxy } from '../../../examples/midnames-local/claim-lane-proxy.mts';
import { openClaimDispatch } from '../../../examples/midnames-local/claim-dispatch.mts';

const registryAddress = '12'.repeat(32);
const accounts = ['34'.repeat(32), '56'.repeat(32), '78'.repeat(32)];
const lanes = [
  { id: 'alice', sponsorPort: 15189, ownerPort: 15190 },
  { id: 'bob', sponsorPort: 15191, ownerPort: 15192 },
];
const destination = (accountAddress, name) => ({
  networkId: 'undeployed',
  registryAddress,
  accountAddress,
  name,
});
const quote = (accountAddress, name) => ({
  ...destination(accountAddress, name),
  id: 'a1'.repeat(32),
  sponsorAddress: 'b2'.repeat(32),
  sponsorPaymentAddress: 'c3'.repeat(32),
  registryPayee: 'd4'.repeat(32),
  night: '10',
  maximumDust: '20',
  expiresAt: Date.now() + 200_000,
});
const token = (setCookie) => setCookie.split(';')[0];

test('two browsers retain separate sponsor wallets and owner-proof lanes across restart', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'passport-claim-lanes-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const routing = createClaimLaneRouting(root, registryAddress, lanes);
  const firstQuote = routing.route(claimQuotePath, destination(accounts[0], 'alice.night'));
  const secondQuote = routing.route(claimQuotePath, destination(accounts[1], 'bob.night'));
  const first = {
    lane: firstQuote.lane,
    setCookie: firstQuote.completeQuote(quote(accounts[0], 'alice.night')),
  };
  const second = {
    lane: secondQuote.lane,
    setCookie: secondQuote.completeQuote(quote(accounts[1], 'bob.night')),
  };
  assert.equal(first.lane.id, 'alice');
  assert.equal(second.lane.id, 'bob');
  assert.notEqual(first.setCookie, second.setCookie);
  assert.match(first.setCookie, /HttpOnly; SameSite=Strict$/);
  assert.equal(routing.owner(token(first.setCookie)).id, first.lane.id);
  assert.equal(routing.owner(token(second.setCookie)).id, second.lane.id);
  const restarted = createClaimLaneRouting(root, registryAddress, lanes);
  assert.equal(
    restarted.route(
      claimPreparedPath,
      { quote: quote(accounts[0], 'alice.night') },
      token(first.setCookie),
    ).lane.id,
    'alice',
  );
  assert.equal(
    restarted.route(
      claimPreparedPath,
      { quote: quote(accounts[1], 'bob.night') },
      token(second.setCookie),
    ).lane.id,
    'bob',
  );
  assert.throws(
    () => restarted.route(claimQuotePath, destination(accounts[2], 'carol.night')),
    /No independent claim sponsor/,
  );
  assert.equal(readdirSync(root).length, 2);
  for (const name of readdirSync(root)) assert.equal(statSync(join(root, name)).mode & 0o077, 0);
});

test('a canonically completed original frees its sponsor lane while retaining old status access', (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'passport-claim-completed-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const journal = join(root, 'alice', 'claim-journal');
  mkdirSync(journal, { recursive: true, mode: 0o700 });
  const configured = [
    { ...lanes[0], journalDirectory: journal },
    { ...lanes[1], journalDirectory: join(root, 'bob', 'claim-journal') },
  ];
  const routing = createClaimLaneRouting(root, registryAddress, configured);
  const issued = routing.route(claimQuotePath, destination(accounts[0], 'alice.night'));
  const cookie = token(issued.completeQuote(quote(accounts[0], 'alice.night')));
  const bytes = Uint8Array.of(2, 3, 5);
  const receipt = {
    ...destination(accounts[0], 'alice.night'),
    ownerCommitment: '45'.repeat(32),
    transaction: {
      identifiers: ['00' + '78'.repeat(32)],
      sha256: createHash('sha256').update(bytes).digest('hex'),
    },
  };
  openClaimDispatch(journal).retain(bytes, receipt);
  writeFileSync(join(journal, 'claim-dispatch-fence.json'), JSON.stringify(receipt), {
    mode: 0o600,
  });
  assert.equal(routing.retireCompleted(receipt), false, 'A fence alone cannot free the lane.');
  const archive = join(root, 'alice', `claim-journal-completed-${receipt.transaction.sha256}`);
  renameSync(journal, archive);
  mkdirSync(journal, { mode: 0o700 });
  assert.equal(routing.retireCompleted(receipt), false, 'An archive needs its indexed marker.');
  assert.equal(routing.retireArchivedCompleted(), 0);
  writeFileSync(
    join(archive, 'claim-indexed-success.json'),
    JSON.stringify({ receipt, finalizedHash: 'ab'.repeat(32) }),
    { mode: 0o600 },
  );
  assert.equal(routing.retireArchivedCompleted(), 1);
  assert.equal(routing.retireArchivedCompleted(), 0);
  assert.equal(routing.retireCompleted(receipt), false);
  assert.equal(routing.route(claimStatusPath, receipt, cookie).lane.id, 'alice');
  assert.throws(() => routing.route(claimStatusPath, receipt), /only its original status/);
  assert.throws(() => routing.route(claimQuotePath, destination(accounts[0], 'new.night'), cookie));
  const restarted = createClaimLaneRouting(root, registryAddress, configured);
  assert.equal(restarted.route(claimStatusPath, receipt, cookie).lane.id, 'alice');
  const next = restarted.route(claimQuotePath, destination(accounts[1], 'bob.night'));
  assert.equal(next.lane.id, 'alice');
  next.cancelQuote();
});

test('foreign browsers cannot read an original or take over an assigned lane', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'passport-claim-lanes-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const routing = createClaimLaneRouting(root, registryAddress, lanes);
  const firstQuote = routing.route(claimQuotePath, destination(accounts[0], 'alice.night'));
  const secondQuote = routing.route(claimQuotePath, destination(accounts[1], 'bob.night'));
  const first = { setCookie: firstQuote.completeQuote(quote(accounts[0], 'alice.night')) };
  const second = { setCookie: secondQuote.completeQuote(quote(accounts[1], 'bob.night')) };
  assert.throws(
    () =>
      routing.route(
        claimPreparedPath,
        { quote: quote(accounts[0], 'alice.night') },
        token(second.setCookie),
      ),
    /other account claim lane/,
  );
  assert.throws(
    () => routing.route(claimQuotePath, destination(accounts[0], 'alice.night')),
    /cookie is missing/,
  );
  assert.throws(
    () =>
      routing.route(
        claimQuotePath,
        destination(accounts[2], 'carol.night'),
        token(first.setCookie),
      ),
    /no claim lane/,
  );
  assert.throws(
    () => routing.owner(`passport_claim_lane_${registryAddress}=00`),
    /Invalid claim lane cookie/,
  );
  assert.equal(
    routing.route(claimQuotePath, destination(accounts[0], 'alice.night'), token(first.setCookie))
      .lane.id,
    'alice',
  );
});

test('a refused or invalid first quote releases capacity without creating a wallet assignment', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'passport-claim-refused-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const routing = createClaimLaneRouting(root, registryAddress, lanes);
  const rejected = routing.route(claimQuotePath, destination(accounts[0], 'alice.night'));
  assert.throws(
    () => rejected.completeQuote(quote(accounts[1], 'bob.night')),
    /changed the requested account or name/,
  );
  assert.deepEqual(readdirSync(root), []);
  const cancelled = routing.route(claimQuotePath, destination(accounts[0], 'alice.night'));
  cancelled.cancelQuote();
  assert.deepEqual(readdirSync(root), []);
  const next = routing.route(claimQuotePath, destination(accounts[1], 'bob.night'));
  assert.equal(next.lane.id, 'alice');
  next.completeQuote(quote(accounts[1], 'bob.night'));
  assert.equal(readdirSync(root).length, 1);
});

test('a lost first quote response releases its lane only after all quotes expire without an original', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'passport-claim-lost-quote-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const journal = join(root, 'alice', 'claim-journal');
  mkdirSync(journal, { mode: 0o700, recursive: true });
  const configured = [
    { ...lanes[0], journalDirectory: journal },
    { ...lanes[1], journalDirectory: join(root, 'bob', 'claim-journal') },
  ];
  const routing = createClaimLaneRouting(root, registryAddress, configured);
  const first = routing.route(claimQuotePath, destination(accounts[0], 'alice.night'));
  const issued = { ...quote(accounts[0], 'alice.night'), expiresAt: Date.now() + 100 };
  writeFileSync(join(journal, `quote-${issued.id}.json`), JSON.stringify(issued), { mode: 0o600 });
  const firstCookie = first.completeQuote(issued); // The response and cookie never reach the browser.
  assert.throws(
    () => routing.route(claimQuotePath, destination(accounts[0], 'alice.night')),
    /cookie is missing/,
  );
  await new Promise((resolve) => setTimeout(resolve, 120));
  const later = { ...issued, id: 'b3'.repeat(32), expiresAt: Date.now() + 100 };
  writeFileSync(join(journal, `quote-${later.id}.json`), JSON.stringify(later), { mode: 0o600 });
  assert.throws(
    () => routing.route(claimQuotePath, destination(accounts[0], 'alice.night')),
    /cookie is missing/,
  );
  await new Promise((resolve) => setTimeout(resolve, 120));
  const inFlight = routing.route(
    claimQuotePath,
    destination(accounts[0], 'alice.night'),
    token(firstCookie),
  );
  assert.throws(
    () => routing.route(claimQuotePath, destination(accounts[0], 'alice.night')),
    /cookie is missing/,
  );
  inFlight.release();
  const recovered = routing.route(claimQuotePath, destination(accounts[0], 'alice.night'));
  assert.equal(recovered.lane.id, 'alice');
  recovered.cancelQuote();
  assert.equal(
    readdirSync(root).filter((entry) => entry.startsWith('claim-lane-assignment-retired-')).length,
    1,
  );
  const restarted = createClaimLaneRouting(root, registryAddress, configured);
  const second = restarted.route(claimQuotePath, destination(accounts[1], 'bob.night'));
  assert.equal(second.lane.id, 'alice');
  const secondIssued = {
    ...quote(accounts[1], 'bob.night'),
    id: 'c4'.repeat(32),
    expiresAt: Date.now() + 100,
  };
  writeFileSync(join(journal, `quote-${secondIssued.id}.json`), JSON.stringify(secondIssued), {
    mode: 0o600,
  });
  second.completeQuote(secondIssued); // A second browser loses its first response on the reused lane.
  await new Promise((resolve) => setTimeout(resolve, 120));
  const recoveredAgain = restarted.route(claimQuotePath, destination(accounts[1], 'bob.night'));
  assert.equal(recoveredAgain.lane.id, 'alice');
  recoveredAgain.cancelQuote();
  assert.equal(
    readdirSync(root).filter((entry) => entry.startsWith('claim-lane-assignment-retired-')).length,
    2,
  );
});

test('an expired quote never releases a lane after preparation has begun', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'passport-claim-retained-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const journal = join(root, 'alice', 'claim-journal');
  mkdirSync(journal, { mode: 0o700, recursive: true });
  const configured = [
    { ...lanes[0], journalDirectory: journal },
    { ...lanes[1], journalDirectory: join(root, 'bob', 'claim-journal') },
  ];
  const routing = createClaimLaneRouting(root, registryAddress, configured);
  const first = routing.route(claimQuotePath, destination(accounts[0], 'alice.night'));
  const issued = { ...quote(accounts[0], 'alice.night'), expiresAt: Date.now() + 100 };
  writeFileSync(join(journal, `quote-${issued.id}.json`), JSON.stringify(issued), { mode: 0o600 });
  first.completeQuote(issued);
  writeFileSync(
    join(journal, `quote-decision-${issued.id}.json`),
    JSON.stringify({
      kind: 'intent',
      digest: 'd5'.repeat(32),
      ownerCommitment: 'e6'.repeat(32),
      proofSha256: 'f7'.repeat(32),
    }),
    { mode: 0o600 },
  );
  await new Promise((resolve) => setTimeout(resolve, 120));
  assert.throws(
    () => routing.route(claimQuotePath, destination(accounts[0], 'alice.night')),
    /cookie is missing/,
  );
  writeFileSync(join(journal, 'claim-prepare-intent.json'), '{}', { mode: 0o600 });
  assert.throws(
    () => routing.route(claimQuotePath, destination(accounts[0], 'alice.night')),
    /cookie is missing/,
  );
  assert.equal(
    readdirSync(root).filter((entry) => entry.startsWith('claim-lane-assignment-retired-')).length,
    0,
  );
});

const listen = async (server) => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server.address().port;
};
const close = (server) => new Promise((resolve) => server.close(resolve));
const send = (port, path, input, cookie) =>
  new Promise((resolve, reject) => {
    const bytes = input === undefined ? undefined : Buffer.from(JSON.stringify(input));
    const request = httpRequest(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method: bytes ? 'POST' : 'GET',
        headers: {
          host: 'localhost:5173',
          ...(bytes && {
            origin: 'http://localhost:5173',
            'content-type': 'application/json',
            'content-length': bytes.length,
          }),
          ...(cookie && { cookie }),
        },
      },
      (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () =>
          resolve({
            status: response.statusCode,
            cookie: response.headers['set-cookie']?.[0],
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
      },
    );
    request.on('error', reject);
    request.end(bytes);
  });

test(
  'independent quotes keep their lanes while owner proof waits for the registry turn',
  { timeout: 5000 },
  async (t) => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'passport-claim-proxy-')));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const laneServers = [];
    const configured = [];
    for (const id of ['alice', 'bob']) {
      let issued = 0;
      const journalDirectory = join(root, id, 'claim-journal');
      mkdirSync(journalDirectory, { recursive: true, mode: 0o700 });
      const sponsor = createServer((request, response) => {
        assert.equal(request.headers.cookie, undefined);
        void (async () => {
          let raw = '';
          for await (const chunk of request) raw += chunk.toString('utf8');
          if (request.url === claimQuotePath && (id === 'bob' || issued++ === 0)) {
            const requested = JSON.parse(raw);
            const terms = quote(requested.accountAddress, requested.name);
            writeFileSync(join(journalDirectory, `quote-${terms.id}.json`), JSON.stringify(terms), {
              mode: 0o600,
            });
            response
              .writeHead(200, { 'content-type': 'application/json' })
              .end(JSON.stringify(terms));
          } else response.writeHead(id === 'alice' ? 423 : 200).end(id);
        })();
      });
      const owner = createServer((_request, response) => response.writeHead(200).end(id));
      laneServers.push(sponsor, owner);
      configured.push({
        id,
        sponsorPort: await listen(sponsor),
        ownerPort: await listen(owner),
        journalDirectory,
      });
    }
    t.after(async () => {
      for (const server of laneServers) await close(server);
    });
    const proxy = createClaimLaneProxy(root, registryAddress, configured);
    const port = await listen(proxy);
    t.after(() => close(proxy));
    const first = await send(port, claimQuotePath, destination(accounts[0], 'alice.night'));
    const second = await send(port, claimQuotePath, destination(accounts[1], 'bob.night'));
    assert.equal(first.status, 200);
    assert.equal(JSON.parse(first.body).accountAddress, accounts[0]);
    assert.equal(second.status, 200);
    assert.equal(JSON.parse(second.body).accountAddress, accounts[1]);
    const firstAdmit = await send(
      port,
      claimAdmissionPath,
      { quote: JSON.parse(first.body) },
      token(first.cookie),
    );
    assert.equal(firstAdmit.status, 200);
    const secondAdmit = await send(
      port,
      claimAdmissionPath,
      { quote: JSON.parse(second.body) },
      token(second.cookie),
    );
    assert.equal(secondAdmit.status, 423);
    assert.equal(JSON.parse(secondAdmit.body).code, 'RegistryTurnBusy');
    const full = await send(port, claimQuotePath, destination(accounts[2], 'carol.night'));
    assert.equal(full.status, 423);
    assert.equal(JSON.parse(full.body).code, 'ClaimLaneCapacity');
    assert.equal(
      (
        await send(
          port,
          claimQuotePath,
          destination(accounts[0], 'alice.night'),
          token(first.cookie),
        )
      ).status,
      423,
    );
    assert.equal(
      (await send(port, '/owner-claim/context', undefined, token(first.cookie))).body,
      'alice',
    );
    assert.equal(
      (await send(port, '/owner-claim/context', undefined, token(second.cookie))).status,
      403,
    );
    assert.equal((await send(port, '/owner-claim/context')).status, 403);
    assert.equal((await send(port, '/owner-proof/prove', {}, token(first.cookie))).status, 404);
    assert.equal(
      (
        await send(
          port,
          claimPreparedPath,
          { quote: quote(accounts[0], 'alice.night') },
          token(second.cookie),
        )
      ).status,
      403,
    );
    await close(proxy);
    const reopened = createClaimLaneProxy(root, registryAddress, configured);
    const reopenedPort = await listen(reopened);
    t.after(() => close(reopened));
    assert.equal(
      (
        await send(
          reopenedPort,
          claimQuotePath,
          destination(accounts[0], 'alice.night'),
          token(first.cookie),
        )
      ).status,
      423,
    );
    assert.equal(
      (await send(reopenedPort, '/owner-claim/context', undefined, token(second.cookie))).status,
      403,
    );
  },
);

test(
  'a new browser quote recycles only a sponsor-confirmed completed lane',
  { timeout: 5000 },
  async (t) => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'passport-claim-recycle-')));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const servers = [];
    const configured = [];
    const originals = new Map();
    for (const id of ['alice', 'bob']) {
      const journal = join(root, id, 'claim-journal');
      mkdirSync(journal, { mode: 0o700, recursive: true });
      const sponsor = createServer((request, response) => {
        void (async () => {
          assert.equal(request.headers.cookie, undefined);
          let raw = '';
          for await (const chunk of request) raw += chunk.toString('utf8');
          const input = JSON.parse(raw);
          if (request.url === claimQuotePath) {
            response
              .writeHead(200, { 'content-type': 'application/json' })
              .end(JSON.stringify(quote(input.accountAddress, input.name)));
          } else if (request.url === claimStatusPath) {
            const original = originals.get(id);
            assert.deepEqual(input, original);
            const archive = join(
              root,
              id,
              `claim-journal-completed-${original.transaction.sha256}`,
            );
            if (openClaimDispatch(journal).preparedReceipt()) {
              renameSync(journal, archive);
              mkdirSync(journal, { mode: 0o700 });
              writeFileSync(
                join(archive, 'claim-indexed-success.json'),
                JSON.stringify({ receipt: original, finalizedHash: 'ab'.repeat(32) }),
                { mode: 0o600 },
              );
            }
            response
              .writeHead(200, { 'content-type': 'application/json' })
              .end('{"status":"sent-or-unknown"}');
          } else response.writeHead(404).end();
        })().catch((error) => response.destroy(error));
      });
      const owner = createServer((_request, response) => response.writeHead(200).end(id));
      servers.push(sponsor, owner);
      configured.push({
        id,
        sponsorPort: await listen(sponsor),
        ownerPort: await listen(owner),
        journalDirectory: journal,
      });
    }
    t.after(async () => {
      for (const server of servers) await close(server);
    });
    const proxy = createClaimLaneProxy(root, registryAddress, configured);
    const port = await listen(proxy);
    t.after(() => close(proxy));
    const first = await send(port, claimQuotePath, destination(accounts[0], 'alice.night'));
    const second = await send(port, claimQuotePath, destination(accounts[1], 'bob.night'));
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    const bytes = Uint8Array.of(2, 3, 5);
    const original = {
      ...destination(accounts[0], 'alice.night'),
      ownerCommitment: '45'.repeat(32),
      transaction: {
        identifiers: ['00' + '78'.repeat(32)],
        sha256: createHash('sha256').update(bytes).digest('hex'),
      },
    };
    originals.set('alice', original);
    openClaimDispatch(configured[0].journalDirectory).retain(bytes, original);
    writeFileSync(
      join(configured[0].journalDirectory, 'claim-dispatch-fence.json'),
      JSON.stringify(original),
      { mode: 0o600 },
    );
    assert.equal(
      (await send(port, claimQuotePath, destination(accounts[2], 'carol.night'))).status,
      200,
    );
    assert.equal((await send(port, claimStatusPath, original, token(first.cookie))).status, 200);
    assert.equal(
      (await send(port, claimQuotePath, destination(accounts[0], 'new.night'), token(first.cookie)))
        .status,
      403,
    );
    await close(proxy);
    const restarted = createClaimLaneProxy(root, registryAddress, configured);
    const restartedPort = await listen(restarted);
    t.after(() => close(restarted));
    assert.equal(
      (await send(restartedPort, claimStatusPath, original, token(first.cookie))).status,
      200,
    );
    assert.equal(
      (await send(restartedPort, claimQuotePath, destination(accounts[2], 'carol.night'))).status,
      423,
    );
  },
);
