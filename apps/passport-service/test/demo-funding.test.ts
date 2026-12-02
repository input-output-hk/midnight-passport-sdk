import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttpServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createServer } from '@input-output-hk/mn-passport-service';
import type { ServiceConfig } from '../src/config.ts';
import { demoFundingRoute } from '../src/routes/demo-funding.ts';

const dir = mkdtempSync(join(tmpdir(), 'passport-demo-funding-'));
const accountAddress = 'a'.repeat(64);
const color = 'b'.repeat(64);
const manifestSha256 = 'c'.repeat(64);
const requestId = '346b2744-dedb-432e-9cbd-2b56f64c5957';
const token = 'demo-token-'.repeat(6);
const registryFile = join(dir, 'registry.json');
const tokenFile = join(dir, 'token');
const assetsFile = join(dir, 'assets.json');
writeFileSync(registryFile, JSON.stringify({ 'undeployed/device': { address: accountAddress } }));
writeFileSync(
  join(dir, 'registry.deployments.json'),
  JSON.stringify({ undeployed: [accountAddress] }),
);
writeFileSync(tokenFile, token);
writeFileSync(
  assetsFile,
  JSON.stringify([
    { color, maxPerRequest: '20', maxPerUtcDay: '100' },
    { color: '00'.repeat(32), maxPerRequest: '10', maxPerUtcDay: '100' },
  ]),
);

const config = {
  networkId: 'undeployed',
  host: '127.0.0.1',
  corsOrigin: 'http://localhost:5173',
  bindingId: 'acc-s3r1.1',
  manifestSha256,
  registryFile,
} as ServiceConfig;

async function listen(server: Server): Promise<number> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('server has no TCP address');
  return address.port;
}

after(() => {
  // The temporary files carry only synthetic test values.
  rmSync(dir, { recursive: true, force: true });
});

test('demo funding is opt-in and restricted to loopback localnet', () => {
  assert.equal(demoFundingRoute(config, {}), undefined);
  const env = {
    PASSPORT_DEMO_FUNDING_ENABLED: '1',
    PASSPORT_FUNDING_TOKEN_FILE: tokenFile,
    PASSPORT_FUNDING_ASSETS_FILE: assetsFile,
  };
  assert.throws(
    () => demoFundingRoute({ ...config, networkId: 'preview' }, env),
    /localnet|undeployed/,
  );
  assert.throws(() => demoFundingRoute({ ...config, host: '0.0.0.0' }, env), /loopback/);
});

test('browser seam keeps token server-side and funds only a registered deployed ACC', async () => {
  let forwarded = 0;
  let wrongManifest = false;
  let asyncReply = false;
  let statusState: 'pending' | 'complete' = 'pending';
  const backend = createHttpServer(async (req, res) => {
    if (req.url === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          networkId: 'undeployed',
          bindingId: config.bindingId,
          manifestSha256: wrongManifest ? 'f'.repeat(64) : manifestSha256,
        }),
      );
      return;
    }
    if (req.url === '/v1/faucet/assets') {
      assert.equal(req.headers.authorization, `Bearer ${token}`);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          networkId: config.networkId,
          bindingId: config.bindingId,
          manifestSha256,
          assets: [
            { color, amount: '10', availability: 'insufficient' },
            { color: '00'.repeat(32), amount: '10', availability: 'available' },
          ],
        }),
      );
      return;
    }
    if (req.url?.startsWith('/v1/faucet/balances?')) {
      assert.equal(req.headers.authorization, `Bearer ${token}`);
      assert.equal(
        new URL(req.url, 'http://localhost').searchParams.get('accountAddress'),
        accountAddress,
      );
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ accountAddress, color, night: '0', fundedAsset: '20' }));
      return;
    }
    if (req.url?.startsWith(`/v1/faucet/fund/${requestId}?`)) {
      assert.equal(req.headers.authorization, `Bearer ${token}`);
      assert.equal(
        new URL(req.url, 'http://localhost').searchParams.get('accountAddress'),
        accountAddress,
      );
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          requestId,
          accountAddress,
          color,
          amount: '10',
          state: statusState,
          ...(statusState === 'complete' && {
            result: { requestId, txId: `00${'d'.repeat(64)}`, creditedBalance: '20' },
          }),
        }),
      );
      return;
    }
    assert.equal(req.url, '/v1/faucet/fund');
    assert.equal(req.headers.authorization, `Bearer ${token}`);
    assert.equal(req.headers.prefer, 'respond-async');
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    assert.equal(body.accountAddress, accountAddress);
    assert.equal(body.color, color);
    assert.equal(body.amount, '10');
    forwarded++;
    if (asyncReply) {
      res.writeHead(202, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ requestId, state: 'pending' }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        requestId,
        txId: `00${'d'.repeat(64)}`,
        preparationTxId: `00${'e'.repeat(64)}`,
        creditedBalance: '20',
      }),
    );
  });
  const backendPort = await listen(backend);
  const route = demoFundingRoute(config, {
    PASSPORT_DEMO_FUNDING_ENABLED: '1',
    PASSPORT_FUNDING_TOKEN_FILE: tokenFile,
    PASSPORT_FUNDING_ASSETS_FILE: assetsFile,
    PASSPORT_FUNDING_URL: `http://127.0.0.1:${backendPort}`,
  });
  assert.ok(route);
  const server = createServer(config, [route]);
  const port = await listen(server);
  const url = `http://127.0.0.1:${port}/v1/demo/funding`;
  try {
    const discovery = await fetch(url);
    assert.deepEqual(await discovery.json(), {
      assets: [
        { color: '00'.repeat(32), amount: '10', availability: 'available' },
        { color, amount: '10', availability: 'insufficient' },
      ],
      balanceAssetColor: color,
    });
    const balances = await fetch(`${url}?accountAddress=${accountAddress}`);
    assert.deepEqual(await balances.json(), {
      assets: [
        { color: '00'.repeat(32), amount: '10', availability: 'available' },
        { color, amount: '10', availability: 'insufficient' },
      ],
      balanceAssetColor: color,
      accountAddress,
      balances: { night: '0', fundedAsset: '20' },
    });
    const post = (address: string, origin: string) =>
      fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin },
        body: JSON.stringify({ accountAddress: address, requestId, color }),
      });
    assert.equal((await post(accountAddress, 'https://other.example')).status, 403);
    assert.equal((await post('e'.repeat(64), config.corsOrigin)).status, 403);
    assert.equal(forwarded, 0);
    const funded = await post(accountAddress, config.corsOrigin);
    assert.equal(funded.status, 200);
    assert.deepEqual(await funded.json(), {
      requestId,
      accountAddress,
      color,
      amount: '10',
      txId: `00${'d'.repeat(64)}`,
      preparationTxId: `00${'e'.repeat(64)}`,
      creditedBalance: '20',
    });
    assert.equal(forwarded, 1);
    asyncReply = true;
    const accepted = await post(accountAddress, config.corsOrigin);
    assert.equal(accepted.status, 202);
    assert.deepEqual(await accepted.json(), { requestId, state: 'pending' });
    const statusUrl = `${url}/${requestId}?accountAddress=${accountAddress}`;
    assert.equal(
      (await fetch(statusUrl)).status,
      200,
      'same-origin GET fetches do not require an Origin header',
    );
    assert.equal(
      (await fetch(statusUrl, { headers: { origin: 'https://other.example' } })).status,
      403,
    );
    const read = () => fetch(statusUrl, { headers: { origin: config.corsOrigin } });
    assert.equal(((await (await read()).json()) as { state: string }).state, 'pending');
    statusState = 'complete';
    assert.equal(((await (await read()).json()) as { state: string }).state, 'complete');
    assert.equal(forwarded, 2, 'status reads never dispatch funding');
    wrongManifest = true;
    assert.equal((await post(accountAddress, config.corsOrigin)).status, 503);
    assert.equal(forwarded, 2, 'a binding mismatch never reaches the funding wallet');
    wrongManifest = false;
    await new Promise<void>((resolve) => backend.close(() => resolve()));
    const starting = await fetch(`${url}?accountAddress=${accountAddress}`);
    assert.equal(starting.status, 503, 'a stopped backend is a retryable outage, not a 500');
    const startingBody = (await starting.json()) as { error: string };
    assert.match(startingBody.error, /starting or unavailable/);
    await new Promise<void>((resolve) => backend.listen(backendPort, '127.0.0.1', resolve));
    assert.equal((await fetch(`${url}?accountAddress=${accountAddress}`)).status, 200);
  } finally {
    server.close();
    backend.close();
  }
});
