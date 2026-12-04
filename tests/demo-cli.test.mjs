import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fund, manifestStatus, parseArgs } from '../scripts/demo.mjs';
import {
  checkedTwoLaneSponsors,
  claimJournalDirectory,
  parseArgs as parseMidnamesArgs,
  sameStoppedProverTemplate,
} from '../scripts/midnames-local-demo.mjs';
import { selectedProver } from '../examples/midnames-local/claim-owner-prover.mjs';
import binding from '../packages/contract/acc-binding-v2.generated.json' with { type: 'json' };

test('demo CLI chooses up by default and parses explicit setup options', () => {
  assert.deepEqual(parseArgs([]), {
    command: 'up',
    arm: 'p256',
    keyService: true,
    funding: false,
    open: false,
    mockPasskey: false,
  });
  const args = ['setup', '--passport-repo', '.', '--no-key-service'];
  const parsed = parseArgs(args);
  assert.equal(parsed.command, 'setup');
  assert.equal(parsed.passportRepo, process.cwd());
  assert.equal(parsed.keyService, false);
  assert.equal(parseArgs(['up', '--funding']).funding, true);
  assert.equal(parseArgs(['up', '--arm', 'jubjub']).arm, 'jubjub');
  assert.throws(() => parseArgs(['up', '--arm', 'k256']), /--arm needs/);
  assert.deepEqual(args, ['setup', '--passport-repo', '.', '--no-key-service']);
  assert.throws(() => parseArgs(['up', '--contract-dir']), /needs a directory/);
  assert.equal(parseArgs(['-h']).help, true);
  assert.throws(() => parseArgs(['reset']), /unknown command/);
});

test('local Midnames candidate profile requires an explicit asset selection', () => {
  const defaultOptions = parseMidnamesArgs(['up']);
  assert.equal(defaultOptions.candidateAssets, undefined);
  const selected = parseMidnamesArgs([
    'up',
    '--setup',
    '--claim',
    '--candidate-assets',
    '/tmp/verified-candidate',
  ]);
  assert.equal(selected.candidateAssets, '/tmp/verified-candidate');
  assert.equal(selected.setup, true);
  assert.equal(selected.claim, true);
  assert.equal(
    parseMidnamesArgs([
      'up',
      '--claim',
      '--candidate-assets',
      '/tmp/verified-candidate',
      '--dedicated-release-prover',
    ]).dedicatedReleaseProver,
    true,
  );
  assert.throws(() => parseMidnamesArgs(['up', '--candidate-assets']), /needs a path/);
  assert.equal(
    parseMidnamesArgs(['up', '--claim', '--claim-journal-id', 'fresh-20261123']).claimJournalId,
    'fresh-20261123',
  );
  for (const invalid of ['../other', '/tmp/other', 'Upper', 'a'.repeat(41)])
    assert.throws(
      () => parseMidnamesArgs(['up', '--claim', '--claim-journal-id', invalid]),
      /--claim-journal-id needs a lowercase/,
    );
  const stable = claimJournalDirectory(
    parseMidnamesArgs([
      'up',
      '--claim',
      '--state-dir',
      '/tmp/demo',
      '--claim-journal-id',
      'candidate-foo',
    ]),
  );
  const candidate = claimJournalDirectory(
    parseMidnamesArgs([
      'up',
      '--claim',
      '--state-dir',
      '/tmp/demo',
      '--candidate-assets',
      '/tmp/assets',
      '--claim-journal-id',
      'foo',
    ]),
  );
  assert.equal(stable, '/tmp/demo/claim-journal-stable-candidate-foo');
  assert.equal(candidate, '/tmp/demo/claim-journal-candidate-foo');
  assert.notEqual(stable, candidate);
  const twoLanes = parseMidnamesArgs([
    'up',
    '--claim',
    '--candidate-assets',
    '/tmp/assets',
    '--claim-lanes',
    '2',
    '--state-dir',
    '/tmp/demo',
  ]);
  assert.equal(twoLanes.claimLanes, 2);
  assert.equal(
    claimJournalDirectory(twoLanes, 1),
    '/tmp/demo/claim-lane-1/claim-journal-candidate',
  );
  assert.equal(
    claimJournalDirectory(twoLanes, 2),
    '/tmp/demo/claim-lane-2/claim-journal-candidate',
  );
  assert.throws(
    () => parseMidnamesArgs(['up', '--claim-lanes', '3']),
    /currently supports exactly 2/,
  );
});

test('a stopped dedicated prover accepts only an identical canonical template after a worktree move', (t) => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'passport-prover-template-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const previous = join(root, 'old', 'docker-compose.release-prover.yml');
  const current = join(root, 'new', 'docker-compose.release-prover.yml');
  mkdirSync(join(root, 'old'));
  mkdirSync(join(root, 'new'));
  writeFileSync(previous, 'image: pinned\n');
  writeFileSync(current, 'image: pinned\n');
  assert.doesNotThrow(() => sameStoppedProverTemplate(previous, current));
  writeFileSync(current, 'image: changed\n');
  assert.throws(() => sameStoppedProverTemplate(previous, current), /bytes changed/);
  mkdirSync(join(root, 'link'));
  const linked = join(root, 'link', 'docker-compose.release-prover.yml');
  symlinkSync(previous, linked);
  assert.throws(() => sameStoppedProverTemplate(previous, linked));
  assert.throws(() => sameStoppedProverTemplate('relative.yml', current), /absolute/);
});

test('local claim owner proof uses only the pinned prover for its profile', () => {
  assert.equal(selectedProver('standalone-0.35'), 'http://127.0.0.1:16320');
  assert.equal(
    selectedProver('standalone-0.35', 'http://127.0.0.1:6300', true),
    'http://127.0.0.1:6300',
  );
  assert.equal(
    selectedProver('standalone-0.35', 'http://127.0.0.1:16320', true, true),
    'http://127.0.0.1:16320',
  );
  assert.throws(() => selectedProver('standalone-0.35', 'http://127.0.0.1:6300', true, true));
  assert.throws(() => selectedProver('standalone-0.35', 'http://127.0.0.1:6300'));
  assert.throws(() => selectedProver('standalone-0.35', 'http://127.0.0.1:16320', true));
  assert.throws(() => selectedProver('standalone-0.35', 'http://127.0.0.1:9999', true));
});

test('two claim sponsor lanes pin distinct funded wallet identities before startup', (t) => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'passport-lane-wallets-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const seeds = ['12'.repeat(32), '34'.repeat(32)];
  const [firstSeed, secondSeed] = seeds;
  assert.ok(firstSeed && secondSeed);
  for (const [index, seed] of seeds.entries()) {
    const label = `claim-lane-${index + 1}`;
    const seedFingerprint = createHash('sha256').update(Buffer.from(seed, 'hex')).digest('hex');
    writeFileSync(join(root, `${label}-seed.private.hex`), seed, { mode: 0o600 });
    writeFileSync(
      join(root, `${label}-wallet-provision.json`),
      JSON.stringify({
        label,
        status: 'complete',
        seedFingerprint,
      }),
      { mode: 0o600 },
    );
  }
  checkedTwoLaneSponsors(root);
  checkedTwoLaneSponsors(root);
  writeFileSync(join(root, 'claim-lane-2-seed.private.hex'), firstSeed);
  assert.throws(() => checkedTwoLaneSponsors(root), /seed differs from provisioned wallet/);
  writeFileSync(join(root, 'claim-lane-2-seed.private.hex'), secondSeed);
  const changed = createHash('sha256')
    .update(Buffer.from('56'.repeat(32), 'hex'))
    .digest('hex');
  writeFileSync(
    join(root, 'claim-lane-2-wallet-provision.json'),
    JSON.stringify({
      label: 'claim-lane-2',
      status: 'complete',
      seedFingerprint: changed,
    }),
  );
  assert.throws(() => checkedTwoLaneSponsors(root), /seed differs from provisioned wallet/);
  writeFileSync(join(root, 'claim-lane-2-seed.private.hex'), '56'.repeat(32));
  assert.throws(() => checkedTwoLaneSponsors(root), /wallet changed after its first run/);
});

test('demo fund command sends a pinned authenticated request with the caller idempotency key', async () => {
  const temporary = mkdtempSync(join(tmpdir(), 'passport-demo-fund-'));
  const tokenFile = join(temporary, 'token');
  writeFileSync(tokenFile, 'test-token');
  const previousToken = process.env.PASSPORT_FUNDING_TOKEN_FILE;
  const previousUrl = process.env.PASSPORT_FUNDING_URL;
  /** @type {{ requestId: string } | undefined} */
  let posted;
  const server = createServer(async (request, response) => {
    response.setHeader('content-type', 'application/json');
    if (request.url === '/healthz') {
      response.end(
        JSON.stringify({
          networkId: 'undeployed',
          bindingId: binding.id,
          manifestSha256: binding.manifestSha256,
        }),
      );
      return;
    }
    assert.equal(request.headers.authorization, 'Bearer test-token');
    let body = '';
    for await (const chunk of request) body += chunk;
    posted = /** @type {{ requestId: string }} */ (JSON.parse(body));
    response.end(
      JSON.stringify({ requestId: posted.requestId, txId: 'tx-1', creditedBalance: '10' }),
    );
  });
  await new Promise((resolveReady) => server.listen(0, '127.0.0.1', () => resolveReady(undefined)));
  try {
    const address = 'ab'.repeat(32);
    const color = 'cd'.repeat(32);
    const requestId = '12345678-1234-4234-9234-123456789abc';
    process.env.PASSPORT_FUNDING_TOKEN_FILE = tokenFile;
    const bound = /** @type {import('node:net').AddressInfo} */ (server.address());
    process.env.PASSPORT_FUNDING_URL = `http://127.0.0.1:${bound.port}`;
    const options = parseArgs([
      'fund',
      '--account',
      address,
      '--color',
      color,
      '--amount',
      '10',
      '--request-id',
      requestId,
    ]);
    const result = await fund(options);
    assert.equal(result.txId, 'tx-1');
    assert.deepEqual(posted, {
      requestId,
      networkId: 'undeployed',
      bindingId: binding.id,
      manifestSha256: binding.manifestSha256,
      accountAddress: address,
      color,
      amount: '10',
    });
    process.env.PASSPORT_FUNDING_URL = 'http://example.test';
    await assert.rejects(fund(options), /HTTPS or loopback HTTP/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (previousToken === undefined) delete process.env.PASSPORT_FUNDING_TOKEN_FILE;
    else process.env.PASSPORT_FUNDING_TOKEN_FILE = previousToken;
    if (previousUrl === undefined) delete process.env.PASSPORT_FUNDING_URL;
    else process.env.PASSPORT_FUNDING_URL = previousUrl;
    rmSync(temporary, { recursive: true, force: true });
  }
});

test('demo setup rejects an ACC manifest that differs from its release binding', () => {
  const contract = mkdtempSync(join(tmpdir(), 'passport-demo-cli-'));
  try {
    const compiler = join(contract, 'contracts/managed/account/compiler');
    assert.equal(manifestStatus(contract), 'missing');
    mkdirSync(compiler, { recursive: true });
    const manifest = '{}';
    writeFileSync(join(compiler, 'contract-manifest.json'), manifest);
    assert.throws(
      () => manifestStatus(contract),
      new RegExp(createHash('sha256').update(manifest).digest('hex')),
    );
  } finally {
    rmSync(contract, { recursive: true, force: true });
  }
});
