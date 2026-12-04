import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectedProver } from './claim-owner-prover.mjs';
import { ownerParams } from './owner-params.mjs';

const app = new URL('../../apps/passport-dapp/', import.meta.url);
const load = (name) => import(import.meta.resolve(name, new URL('package.json', app).href));
const zkirNodeEntry = fileURLToPath(
  import.meta.resolve('@midnightntwrk/zkir-v3', new URL('package.json', app).href),
);
const zkirBrowserEntry = join(dirname(zkirNodeEntry), 'midnight_zkir_wasm.js');
const routes = {
  '/owner-artifact/bzkir': 'zkir/create_domain.bzkir',
  '/owner-artifact/prover': 'keys/create_domain.prover',
  '/owner-artifact/verifier': 'keys/create_domain.verifier',
};

function verifiedParams(bytes) {
  const hash = createHash('sha256').update(bytes).digest('hex');
  assert.equal(hash, ownerParams.sha256, 'Public owner proof parameters differ from their pin.');
  return bytes;
}

async function loadParams(path) {
  if (path && existsSync(path)) {
    const stat = lstatSync(path);
    assert.ok(
      stat.isFile() &&
        !stat.isSymbolicLink() &&
        stat.nlink === 1 &&
        stat.size === ownerParams.bytes,
    );
    return verifiedParams(readFileSync(path));
  }
  const answer = await fetch(ownerParams.source, {
    redirect: 'error',
    signal: AbortSignal.timeout(60_000),
  });
  if (answer.status !== 200 || !answer.body) {
    await answer.body?.cancel();
    throw new Error('Public owner proof parameters are unavailable.');
  }
  const declared = answer.headers.get('content-length');
  if (declared !== null && Number(declared) !== ownerParams.bytes) {
    await answer.body.cancel();
    throw new Error('Public proof parameter size changed.');
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of answer.body) {
    length += chunk.byteLength;
    assert.ok(length <= ownerParams.bytes, 'Public proof parameters exceeded their pin.');
    chunks.push(chunk);
  }
  assert.equal(length, ownerParams.bytes, 'Public proof parameters were truncated.');
  const bytes = verifiedParams(Buffer.concat(chunks, length));
  if (path) {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    const temporary = `${path}.${randomBytes(8).toString('hex')}.tmp`;
    try {
      writeFileSync(temporary, bytes, { flag: 'wx', mode: 0o600 });
      renameSync(temporary, path);
    } finally {
      if (existsSync(temporary)) unlinkSync(temporary);
    }
  }
  return bytes;
}

function ownerMiddleware(assets, context, publicOrigin, paramsPath) {
  let parameters;
  return {
    name: 'midnames-owner-local',
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        const origin = publicOrigin ?? server.resolvedUrls?.local[0]?.replace(/\/$/, '');
        if (!origin || request.headers.host !== new URL(origin).host) {
          response.writeHead(403).end();
          return;
        }
        if (context && request.method === 'GET' && request.url === '/owner-claim/context') {
          response.writeHead(200, {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
          });
          response.end(JSON.stringify(context));
          return;
        }
        if (request.method === 'GET' && request.url === `/owner-artifact/params/${ownerParams.k}`) {
          parameters ??= loadParams(paramsPath).catch((error) => {
            parameters = undefined;
            throw error;
          });
          void parameters.then(
            (bytes) => {
              response.writeHead(200, {
                'Content-Type': 'application/octet-stream',
                'Cache-Control': 'private, max-age=3600',
              });
              response.end(bytes);
            },
            () => response.writeHead(502).end(),
          );
          return;
        }
        if (request.method === 'GET' && Object.hasOwn(routes, request.url)) {
          response.writeHead(200, { 'Content-Type': 'application/octet-stream' });
          response.end(readFileSync(join(assets, routes[request.url])));
          return;
        }
        next();
      });
    },
  };
}

function stageOwnerSources(input, root) {
  const manifestFile =
    input.registryProfile === 'standalone-0.36.1'
      ? 'registry-manifest-0361.json'
      : 'registry-manifest.json';
  const manifestUrl = new URL(manifestFile, import.meta.url);
  const manifest = JSON.parse(readFileSync(manifestUrl, 'utf8'));
  const registry = readFileSync(input.modulePath);
  assert.equal(
    createHash('sha256').update(registry).digest('hex'),
    manifest.compiled['contract/index.js'],
  );
  symlinkSync(join(input.ref, 'node_modules'), join(root, 'node_modules'));
  writeFileSync(join(root, 'registry.mjs'), registry);
  copyFileSync(manifestUrl, join(root, 'registry-manifest.json'));
  for (const name of [
    'claim-owner-browser-entry.mjs',
    'claim-owner-proof-worker.mjs',
    'owner-params.mjs',
    'deletion-credit.mjs',
  ])
    copyFileSync(new URL(name, import.meta.url), join(root, name));
}

function ownerViteConfig(root, plugins, profile) {
  return {
    root,
    configFile: false,
    logLevel: 'silent',
    plugins,
    resolve: {
      alias: [
        ...(profile === 'standalone-0.36.1'
          ? [
              {
                find: /^@midnight-ntwrk\/midnight-js-protocol\/ledger$/,
                replacement: '@midnight-ntwrk/midnight-js-protocol/v9',
              },
            ]
          : []),
        {
          find: '@midnightntwrk/zkir-v3',
          replacement: zkirBrowserEntry,
        },
        {
          find: /^(node:)?buffer$/,
          replacement: new URL('node_modules/buffer/index.js', app).pathname,
        },
        { find: /^(node:)?assert$/, replacement: new URL('src/shims/assert.ts', app).pathname },
        { find: 'isomorphic-ws', replacement: new URL('src/shims/ws.ts', app).pathname },
      ],
    },
    build: { target: 'esnext' },
    // The local claim-lane proxy connects to owner ports over IPv4 loopback.
    preview: { port: 0, host: '127.0.0.1', strictPort: true },
  };
}

/** Serve the owner bundle behind the regular demo's localhost origin. */
export async function startDemoOwnerBundle(
  input,
  publicContext,
  origin = 'http://localhost:5173',
  port = 0,
  onStage = () => {},
) {
  const profile = input.registryProfile ?? 'standalone-0.35';
  assert.ok(profile === 'standalone-0.35' || profile === 'standalone-0.36.1');
  selectedProver(
    profile,
    input.proverUrl,
    input.candidateBinding,
    process.env.PASSPORT_DEDICATED_RELEASE_PROVER === '1',
  );
  const demo = new URL(origin);
  assert.equal(demo.origin, origin);
  assert.equal(demo.protocol, 'http:');
  assert.equal(demo.hostname, 'localhost');
  const [{ build, preview }, { default: wasm }] = await Promise.all([
    load('vite'),
    load('vite-plugin-wasm'),
  ]);
  const root = mkdtempSync(join(dirname(input.modulePath), 'demo-owner-'));
  try {
    onStage(root);
    stageOwnerSources(input, root);
    const { networkId, registryAddress, sponsorAddress, indexerUrl, indexerWsUrl, walletKeys } =
      publicContext;
    const context = {
      networkId,
      registryAddress,
      sponsorAddress,
      indexerUrl,
      indexerWsUrl,
      walletKeys: { coin: walletKeys.coin, encryption: walletKeys.encryption },
    };
    const removeStage = () => rmSync(root, { recursive: true, force: true });
    const config = ownerViteConfig(
      root,
      [
        wasm(),
        ownerMiddleware(input.assets, context, origin, input.paramsPath),
        { name: 'midnames-owner-stage', closePreviewServer: removeStage },
      ],
      profile,
    );
    config.preview.port = port;
    config.base = '/owner-claim/';
    config.worker = { format: 'es', plugins: () => [wasm()] };
    const entry = join(root, 'demo-entry.mjs');
    writeFileSync(entry, "export { proveReviewedClaim } from './claim-owner-browser-entry.mjs';");
    config.build.rollupOptions = {
      input: entry,
      preserveEntrySignatures: 'strict',
      output: { entryFileNames: 'entry.js' },
    };
    await build(config);
    const site = await preview(config);
    return {
      origin: new URL(site.resolvedUrls.local[0]).origin,
      close: () => site.close(),
    };
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
}

export async function ownerPage(input, setPhase = () => {}) {
  selectedProver(input.registryProfile ?? 'standalone-0.35', input.proverUrl);
  assert.equal(input.indexerUrl, 'http://127.0.0.1:18108/api/v4/graphql');
  assert.equal(input.indexerWsUrl, 'ws://127.0.0.1:18108/api/v4/graphql/ws');
  const reviewedQuote = input.reviewedQuote;
  if (reviewedQuote) {
    assert.equal(reviewedQuote.networkId, 'undeployed');
    assert.equal(reviewedQuote.registryAddress, input.registryAddress);
    assert.equal(reviewedQuote.accountAddress, input.accountAddress);
    assert.equal(reviewedQuote.name, input.label + '.night');
    assert.equal(
      reviewedQuote.sponsorAddress,
      Buffer.from(input.childOwnerAddress).toString('hex'),
    );
    assert.equal(reviewedQuote.night, String(input.price.cost_long));
    assert.ok(reviewedQuote.expiresAt > Date.now());
  }
  const [{ build, preview }, { default: wasm }, { chromium }] = await Promise.all([
    load('vite'),
    load('vite-plugin-wasm'),
    load('playwright-core'),
  ]);
  const root = mkdtempSync(join(dirname(input.modulePath), 'chromium-owner-'));
  try {
    stageOwnerSources(input, root);
    copyFileSync(
      new URL('claim-owner-qualification-entry.mjs', import.meta.url),
      join(root, 'claim-owner-qualification-entry.mjs'),
    );
    writeFileSync(
      join(root, 'index.html'),
      '<!doctype html><title>Midnames owner qualification</title><pre id="claim-review"></pre><button id="claim-approve" type="button">Approve this claim</button><script type="module" src="/claim-owner-qualification-entry.mjs"></script>',
    );
    const context = reviewedQuote && {
      networkId: reviewedQuote.networkId,
      registryAddress: input.registryAddress,
      sponsorAddress: reviewedQuote.sponsorAddress,
      indexerUrl: input.indexerUrl,
      indexerWsUrl: input.indexerWsUrl,
      walletKeys: input.walletKeys,
    };
    const config = ownerViteConfig(
      root,
      [wasm(), ownerMiddleware(input.assets, context, undefined, input.paramsPath)],
      input.registryProfile ?? 'standalone-0.35',
    );
    config.worker = { format: 'es', plugins: () => [wasm()] };
    setPhase('browser-build');
    await build(config);
    const site = await preview(config);
    let browser;
    try {
      browser = await chromium.launch({
        executablePath:
          process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      });
      const context = await browser.newContext();
      const page = await context.newPage();
      let proofRequests = 0;
      let privateProofRequests = 0;
      page.on('request', (request) => {
        if (request.url().includes('/owner-artifact/params/')) proofRequests++;
        if (request.url().includes('/owner-proof/')) privateProofRequests++;
      });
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
      const publicInput = {
        registryAddress: input.registryAddress,
        accountAddress: input.accountAddress,
        indexerUrl: input.indexerUrl,
        indexerWsUrl: input.indexerWsUrl,
        walletKeys: input.walletKeys,
        childOwnerAddress: input.childOwnerAddress,
        rootId: input.rootId,
        label: input.label,
        price: input.price,
      };
      await page.goto(site.resolvedUrls.local[0]);
      await page.waitForFunction(() => globalThis.midnamesOwner, undefined, { timeout: 15_000 });
      setPhase('browser-enroll');
      const id = await page.evaluate(() => globalThis.midnamesOwner.enroll());
      setPhase('browser-prove');
      let result;
      if (reviewedQuote) {
        const visible = JSON.stringify(reviewedQuote);
        await page.evaluate(
          ({ quote, credential, visible }) => {
            document.querySelector('#claim-review').textContent = visible;
            globalThis.midnamesReviewedProof = new Promise((resolve, reject) => {
              document
                .querySelector('#claim-approve')
                .addEventListener(
                  'click',
                  () =>
                    globalThis.midnamesOwner.proveReviewed(quote, credential).then(resolve, reject),
                  { once: true },
                );
            });
          },
          { quote: reviewedQuote, credential: id, visible },
        );
        assert.equal(await page.locator('#claim-review').innerText(), visible);
        assert.equal(proofRequests, 0, 'No naming proof parameters before quote review.');
        assert.ok(reviewedQuote.expiresAt > Date.now());
        await page.locator('#claim-approve').click();
        result = await page.evaluate(() => globalThis.midnamesReviewedProof);
        assert.ok(proofRequests > 0, 'The approved browser loaded local naming proof parameters.');
      } else {
        result = await page.evaluate(
          ({ scope, credential }) => globalThis.midnamesOwner.prove(scope, credential),
          { scope: publicInput, credential: id },
        );
      }
      assert.equal(privateProofRequests, 0, 'The browser did not send a private proof preimage.');
      setPhase('browser-recover');
      await page.reload();
      await page.waitForFunction(() => globalThis.midnamesOwner, undefined, { timeout: 15_000 });
      const restored = await page.evaluate(
        ({ scope, credential }) => globalThis.midnamesOwner.commitment(scope, credential),
        {
          scope: publicInput,
          credential: id,
        },
      );
      assert.equal(restored, result.ownerCommitment);
      return {
        ownerCommitment: result.ownerCommitment,
        bytes: Uint8Array.from(result.bytes),
        restored: true,
        ...(reviewedQuote && { reviewedBeforeProof: true }),
      };
    } finally {
      try {
        await browser?.close();
      } finally {
        await site.close();
      }
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

if (process.send) {
  process.once('message', (input) => {
    let failedAt = 'initialize';
    void ownerPage(input, (phase) => {
      failedAt = phase;
    })
      .catch(() => {
        process.exitCode = 1;
        return { failedAt };
      })
      .then((result) => new Promise((resolve) => process.send(result, resolve)))
      .finally(() => process.disconnect?.());
  });
}
