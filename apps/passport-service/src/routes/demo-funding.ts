import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFileSync } from 'node:fs';
import { demoAssets, availableDemoAssets, preflightRefusal } from './demo-funding-inventory.ts';
import type { ServiceConfig } from '../config.ts';
import { DeploymentLog, sponsoredAddresses } from '../deployments.ts';
import { HttpError, json, readJson, type Route } from '../http.ts';

const ADDRESS = /^[0-9a-f]{64}$/;
const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const TX_ID = /^(?:[0-9a-f]{64}|[0-9a-f]{66})$/;

/** A localnet-only browser seam. The funding wallet and bearer token stay in their own process. */
export function demoFundingRoute(config: ServiceConfig, env: NodeJS.ProcessEnv): Route | undefined {
  if (env.PASSPORT_DEMO_FUNDING_ENABLED !== '1') return undefined;
  if (
    config.networkId !== 'undeployed' ||
    !['127.0.0.1', 'localhost', '::1'].includes(config.host) ||
    config.corsOrigin !== 'http://localhost:5173'
  ) {
    throw new Error('demo funding is allowed only on the loopback undeployed demo');
  }
  const url = new URL(env.PASSPORT_FUNDING_URL ?? 'http://127.0.0.1:8789');
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
    throw new Error('demo funding backend must use loopback HTTP');
  const tokenFile = env.PASSPORT_FUNDING_TOKEN_FILE;
  const assetsFile = env.PASSPORT_FUNDING_ASSETS_FILE;
  if (!tokenFile || !assetsFile) throw new Error('demo funding needs token and asset policy files');
  const token = readFileSync(tokenFile, 'utf8').trim();
  if (token.length < 32) throw new Error('demo funding token is invalid');
  const { assets, balanceAssetColor } = demoAssets(assetsFile);
  const deployments = new DeploymentLog(config);

  const checkedBackend = async (): Promise<void> => {
    let health: Response;
    try {
      health = await fetch(new URL('/healthz', url), { signal: AbortSignal.timeout(5000) });
    } catch {
      throw new HttpError(503, 'funding service is starting or unavailable');
    }
    if (!health.ok) throw new HttpError(503, 'funding service is unavailable');
    let identity: unknown;
    try {
      identity = await health.json();
    } catch {
      throw new HttpError(503, 'funding service health is unavailable');
    }
    if (!identity || typeof identity !== 'object' || Array.isArray(identity))
      throw new HttpError(503, 'funding service health is unavailable');
    const binding = identity as Record<string, unknown>;
    if (
      binding.networkId !== config.networkId ||
      binding.bindingId !== config.bindingId ||
      binding.manifestSha256 !== config.manifestSha256
    ) {
      throw new HttpError(503, 'funding service binding differs from the demo');
    }
  };

  const context: FundingContext = {
    config,
    url,
    token,
    assets,
    balanceAssetColor,
    deployments,
    checkedBackend,
  };
  return async (req, res, requestUrl) => {
    if (requestUrl.pathname === '/v1/demo/value-call') return valueCall(context, req, res);
    if (requestUrl.pathname.startsWith('/v1/demo/funding/'))
      return fundingStatus(context, req, res, requestUrl);
    if (requestUrl.pathname !== '/v1/demo/funding') return false;
    if (req.method === 'GET') return fundingDiscovery(context, res, requestUrl);
    return deposit(context, req, res);
  };
}

async function fundingStatus(
  context: FundingContext,
  req: IncomingMessage,
  res: ServerResponse,
  requestUrl: URL,
) {
  const { config, url, token, deployments, checkedBackend } = context;
  if (req.method !== 'GET') throw new HttpError(405, 'method not allowed');
  if (req.headers.origin && req.headers.origin !== config.corsOrigin)
    throw new HttpError(403, 'demo funding status requires the Passport demo origin');
  const requestId = requestUrl.pathname.slice('/v1/demo/funding/'.length);
  const accountAddress = requestUrl.searchParams.get('accountAddress');
  if (!REQUEST_ID.test(requestId) || !accountAddress || !ADDRESS.test(accountAddress))
    throw new HttpError(400, 'invalid funding status request');
  if (!sponsoredAddresses(config, deployments).has(accountAddress))
    throw new HttpError(403, 'account is not registered and deployed by this demo');
  await checkedBackend();
  const source = new URL(`/v1/faucet/fund/${requestId}`, url);
  source.searchParams.set('accountAddress', accountAddress);
  const response = await fetch(source, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new HttpError(response.status, 'funding original is unavailable');
  const result = (await response.json()) as Record<string, unknown>;
  if (
    result.requestId !== requestId ||
    result.accountAddress !== accountAddress ||
    typeof result.color !== 'string' ||
    typeof result.amount !== 'string' ||
    !/^[1-9][0-9]*$/.test(result.amount) ||
    !['pending', 'complete', 'released'].includes(String(result.state)) ||
    (result.state === 'complete' &&
      (!result.result ||
        typeof result.result !== 'object' ||
        (result.result as Record<string, unknown>).requestId !== requestId))
  )
    throw new HttpError(502, 'funding service returned an invalid original');
  res.setHeader('cache-control', 'no-store');
  json(res, 200, result);
  return true;
}

interface FundingContext {
  readonly config: ServiceConfig;
  readonly url: URL;
  readonly token: string;
  readonly assets: ReturnType<typeof demoAssets>['assets'];
  readonly balanceAssetColor: string;
  readonly deployments: DeploymentLog;
  checkedBackend(): Promise<void>;
}

async function valueCall(context: FundingContext, req: IncomingMessage, res: ServerResponse) {
  const { config, url, token, deployments, checkedBackend } = context;
  if (req.method !== 'POST') throw new HttpError(405, 'method not allowed');
  if (req.headers.origin !== config.corsOrigin)
    throw new HttpError(403, 'demo value calls require the Passport demo origin');
  const body = await readJson(req, 16 * 1024);
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new HttpError(400, 'invalid value call');
  const fields = body as Record<string, unknown>;
  if (
    Object.keys(fields).sort().join(',') !== 'accountAddress,args,circuit' ||
    typeof fields.accountAddress !== 'string' ||
    !ADDRESS.test(fields.accountAddress) ||
    ![
      'withdraw_unshielded_with_p256',
      'withdraw_unshielded_with_jubjub',
      'withdraw_unshielded_with_grant_jubjub',
    ].includes(String(fields.circuit)) ||
    !Array.isArray(fields.args)
  )
    throw new HttpError(400, 'invalid value call');
  if (!sponsoredAddresses(config, deployments).has(fields.accountAddress))
    throw new HttpError(403, 'account is not registered and deployed by this demo');
  await checkedBackend();
  const response = await fetch(new URL('/v1/value-call', url), {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(300_000),
    body: JSON.stringify(body),
  });
  const result = (await response.json()) as Record<string, unknown>;
  if (!response.ok)
    throw new HttpError(
      response.status,
      typeof result.error === 'string' ? result.error : 'value call refused',
    );
  if (typeof result.txHash !== 'string' || !TX_ID.test(result.txHash))
    throw new HttpError(502, 'value service returned an invalid transaction ID');
  json(res, 200, {
    txHash: result.txHash,
    ...(typeof result.blockHeight === 'number' && { blockHeight: result.blockHeight }),
  });
  return true;
}

async function fundingDiscovery(context: FundingContext, res: ServerResponse, requestUrl: URL) {
  const { config, url, token, assets, balanceAssetColor, deployments, checkedBackend } = context;
  const discovery = await availableDemoAssets(config, url, token, assets);
  const address = requestUrl.searchParams.get('accountAddress');
  if (address !== null) {
    if (!ADDRESS.test(address) || !sponsoredAddresses(config, deployments).has(address))
      throw new HttpError(403, 'account is not registered and deployed by this demo');
    await checkedBackend();
    const balanceUrl = new URL('/v1/faucet/balances', url);
    balanceUrl.searchParams.set('accountAddress', address);
    let response: Response;
    try {
      response = await fetch(balanceUrl, {
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new HttpError(503, 'ACC balance read unavailable');
    }
    if (!response.ok) throw new HttpError(503, 'ACC balance read unavailable');
    let body: Record<string, unknown>;
    try {
      body = (await response.json()) as Record<string, unknown>;
    } catch {
      throw new HttpError(502, 'funding service returned invalid ACC balances');
    }
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      body.accountAddress !== address ||
      body.color !== balanceAssetColor ||
      typeof body.night !== 'string' ||
      !/^\d+$/.test(body.night) ||
      typeof body.fundedAsset !== 'string' ||
      !/^\d+$/.test(body.fundedAsset)
    ) {
      throw new HttpError(502, 'funding service returned invalid ACC balances');
    }
    json(res, 200, {
      assets: discovery,
      balanceAssetColor,
      accountAddress: address,
      balances: { night: body.night, fundedAsset: body.fundedAsset },
    });
    return true;
  }
  json(res, 200, { assets: discovery, balanceAssetColor });
  return true;
}

async function deposit(context: FundingContext, req: IncomingMessage, res: ServerResponse) {
  const { config, url, token, assets, deployments, checkedBackend } = context;
  if (req.method !== 'POST') {
    json(res, 405, { error: 'method not allowed' });
    return true;
  }
  if (req.headers.origin !== config.corsOrigin)
    throw new HttpError(403, 'demo funding requires the Passport demo origin');
  const body = await readJson(req, 512);
  if (!body || typeof body !== 'object' || Array.isArray(body))
    throw new HttpError(400, 'invalid funding request');
  const fields = body as Record<string, unknown>;
  if (
    Object.keys(fields).sort().join(',') !== 'accountAddress,color,requestId' ||
    typeof fields.accountAddress !== 'string' ||
    !ADDRESS.test(fields.accountAddress) ||
    typeof fields.requestId !== 'string' ||
    !REQUEST_ID.test(fields.requestId) ||
    typeof fields.color !== 'string' ||
    !assets.some((asset) => asset.color === fields.color)
  ) {
    throw new HttpError(400, 'invalid funding request');
  }
  if (!sponsoredAddresses(config, deployments).has(fields.accountAddress))
    throw new HttpError(403, 'account is not registered and deployed by this demo');

  await checkedBackend();
  const asset = assets.find((candidate) => candidate.color === fields.color);
  if (!asset) throw new HttpError(400, 'invalid funding asset');
  const response = await fetch(new URL('/v1/faucet/fund', url), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      prefer: 'respond-async',
    },
    signal: AbortSignal.timeout(180_000),
    body: JSON.stringify({
      requestId: fields.requestId,
      networkId: config.networkId,
      bindingId: config.bindingId,
      manifestSha256: config.manifestSha256,
      accountAddress: fields.accountAddress,
      color: asset.color,
      amount: asset.amount,
    }),
  });
  const result = (await response.json()) as Record<string, unknown>;
  if (response.status === 202) {
    if (result.requestId !== fields.requestId || result.state !== 'pending')
      throw new HttpError(502, 'funding service returned an invalid pending original');
    json(res, 202, { requestId: fields.requestId, state: 'pending' });
    return true;
  }
  if (!response.ok) {
    const refusal = preflightRefusal(result, fields.requestId);
    if (refusal && [409, 503].includes(response.status)) {
      json(res, response.status, refusal);
      return true;
    }
    const message = typeof result.error === 'string' ? result.error : 'funding was refused';
    throw new HttpError(response.status, message);
  }
  checkDepositConfirmation(result, fields.requestId);
  json(res, 200, {
    requestId: fields.requestId,
    accountAddress: fields.accountAddress,
    color: asset.color,
    amount: asset.amount,
    txId: result.txId,
    ...(result.preparationTxId && { preparationTxId: result.preparationTxId }),
    creditedBalance: result.creditedBalance,
  });
  return true;
}

function checkDepositConfirmation(
  result: Record<string, unknown>,
  requestId: string,
): asserts result is Record<string, unknown> & {
  txId: string;
  preparationTxId?: string;
  creditedBalance: string;
} {
  if (
    result.requestId !== requestId ||
    typeof result.txId !== 'string' ||
    !TX_ID.test(result.txId) ||
    (result.preparationTxId !== undefined &&
      (typeof result.preparationTxId !== 'string' || !TX_ID.test(result.preparationTxId))) ||
    typeof result.creditedBalance !== 'string' ||
    !/^\d+$/.test(result.creditedBalance)
  ) {
    throw new HttpError(502, 'funding service returned an invalid confirmation');
  }
}
