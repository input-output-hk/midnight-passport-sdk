// Synthetic page wiring with two real dev mock passkeys and isolated originals;
// connector, name registry, chain, and wallet payment remain fixtures.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright-core';
import { createServer } from 'vite';
import { reveal } from './journeys/ui.js';
import { assertNightRepairRace } from './night-repair-race.js';
import { assertNightTerminalBrowser } from './night-terminal-browser.js';

const candidate = process.env.PASSPORT_NIGHT_PAGE_CANDIDATE === '1';
const engine = process.env.PASSPORT_NIGHT_PAGE_BROWSER ?? 'chromium';
assert.ok(engine === 'chromium' || engine === 'webkit');
const registryProfile = process.env.PASSPORT_NIGHT_PAGE_REGISTRY_PROFILE ?? 'standalone-0.35';
assert.ok(registryProfile === 'standalone-0.35' || registryProfile === 'standalone-0.36.1');
if (registryProfile === 'standalone-0.36.1') assert.equal(candidate, true);
const binding = candidate ? 'acc-s3r1.1-zkir036' : 'acc-s3r1.1';
const manifest = candidate
  ? '590d3c97db7fce05d5ea85a9bf37c82b7032c498703a2807276ca7ae0ca52e5f'
  : '77fb9c17b0d59047456c43115d9a58f5cb99a226ee73b6b974fd724930c3153f';
const account = '34'.repeat(32);
const registry = '12'.repeat(32);
const connector = `
  export const ARM = 'jubjub', SIGNING_MODE = 'jubjub', NETWORK_ID = 'undeployed';
  export const BINDING_ID = ${JSON.stringify(binding)}, RP_ID = 'localhost';
  export const ORIGIN = location.origin, SERVICE_URL = location.origin;
  export const ARTEFACT_URL = SERVICE_URL + '/v1/zk/' + BINDING_ID;
  export const MANIFEST_SHA256 = ${JSON.stringify(manifest)};
  export const exportDemoGrantOpening = async () => { throw Error('Outside page fixture'); };
  const account = () => ({
    scheme: 'jubjub-schnorr', networkId: NETWORK_ID, bindingId: BINDING_ID,
    address: new URLSearchParams(location.search).has('peer') ? ${JSON.stringify('35'.repeat(32))} : ${JSON.stringify(account)},
    credentialId: (() => {
      const saved = localStorage.getItem('fixture-credential-id');
      return saved ? Uint8Array.from(saved.match(/../g), (byte) => parseInt(byte, 16)) : new Uint8Array(32).fill(1);
    })(),
    async state() {
      return { specVersion: 3, booted: true, authNonce: 0n, deviceEpoch: 0n, entryCount: 1 };
    },
  });
  export const connect = async () => ({
    async createAccount() { return account(); },
    async openAccount() { return account(); },
  });
  export function installShim() { window.midnight = { passport: { connect } }; }
`;
const naming = `
  export function configureMidnames() {
    return {
      provider: {
        id: ${JSON.stringify(`midnames:${registry}`)}, mode: 'external', namespace: 'night',
      },
      async resolve() { return undefined; },
    };
  }
`;
// The finality parser has its own exact-transaction tests. This page fixture
// exercises a saved deposit's read-only failure observation after reopening.
const finality = `
  export async function readFinalizedNightFailure(_indexer, _node, original) {
    return window.__fixtureFailedNightHash === original.hash ? { transaction: {}, blockHash: 'bb'.repeat(32), blockHeight: 2 } : undefined;
  }
  export async function readFinalizedNightLeg() { return undefined; }
  export async function readFinalizedDustRegistration() { return undefined; }
`;

process.env.PASSPORT_MANIFEST_SHA256 = manifest;
process.env.PASSPORT_BINDING_ID = binding;
if (candidate) {
  process.env.PASSPORT_CANDIDATE_LOCAL = '1';
  assert.ok(process.env.PASSPORT_ARTEFACT_DIR, 'Candidate page test needs pinned local assets.');
}
process.env.VITE_MIDNAMES_NIGHT_SEND = '1';
process.env.VITE_MIDNAMES_REGISTRY_PROFILE = registryProfile;
if (registryProfile === 'standalone-0.36.1') {
  process.env.VITE_MIDNAMES_0361_ISOLATED = '1';
  process.env.PASSPORT_MIDNAMES_0361_ISOLATED = '1';
  process.env.MIDNIGHT_STACK = 'isolated-ledger9';
}
process.env.VITE_MIDNAMES_INDEXER_URL = 'http://127.0.0.1:6300';
process.env.VITE_MIDNAMES_INDEXER_WS_URL = 'ws://127.0.0.1:6300';
process.env.VITE_MIDNAMES_NODE_URL = 'http://127.0.0.1:9944';
process.env.VITE_MIDNAMES_CHAIN_ANCHOR_HEIGHT = '1';
process.env.VITE_MIDNAMES_CHAIN_ANCHOR_HASH = 'aa'.repeat(32);
const server = await createServer({
  root: process.cwd(),
  configFile: 'vite.config.ts',
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'named-night-page-fixtures',
      enforce: 'pre',
      configureServer(vite) {
        vite.middlewares.use('/v1/config', (request, response) => {
          const base = `http://${request.headers.host}`;
          response.setHeader('content-type', 'application/json');
          response.end(
            JSON.stringify({
              networkId: 'undeployed',
              bindingId: binding,
              manifestSha256: manifest,
              apiVersions: ['1.0.0-pre.0'],
              indexerUri: 'http://127.0.0.1:6300',
              indexerWsUri: 'ws://127.0.0.1:6300',
              nodeUri: 'http://127.0.0.1:9944',
              proofServerUri: 'http://127.0.0.1:16300',
              zkBaseUrl: `${base}/v1/zk/${binding}`,
              coinPublicKey: '80'.repeat(32),
              encryptionPublicKey: '90'.repeat(32),
            }),
          );
        });
      },
      load(id) {
        const path = id.split('?')[0];
        if (path === `${process.cwd()}/src/connector.ts`) return connector;
        if (path === `${process.cwd()}/src/midnames/config.ts`) return naming;
        if (path === `${process.cwd()}/src/midnames/night-finality.ts`) return finality;
      },
    },
  ],
});
await server.listen();
const address = server.httpServer?.address();
assert.ok(address && typeof address !== 'string');
const origin = `http://127.0.0.1:${address.port}`;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
try {
  browser =
    engine === 'webkit'
      ? await webkit.launch({ headless: true })
      : await chromium.launch({
          executablePath:
            process.env.CHROME_BIN ??
            process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          headless: true,
        });
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const openAccount = async () => {
    await page.goto(origin);
    await page
      .locator('#status')
      .filter({ hasText: /^Ready\./ })
      .waitFor({ state: 'attached' });
    await page.locator('#create').click();
    await page.locator('#account-tab-withdraw').click();
    await page.locator('#account-named-night').waitFor({ state: 'visible' });
    await page.locator('#sendNamedNight').waitFor({ state: 'visible' });
  };
  await openAccount();
  await assertNightTerminalBrowser(context, origin);
  const terminalReview = await page.evaluate(async () => {
    const reviewUrl = '/src/midnames/night-send-failed-review.ts';
    const { reviewTerminalDepositPage } = (await import(
      reviewUrl
    )) as typeof import('../src/midnames/night-send-failed-review.js');
    const original = {
      requestId: '12345678-1234-1234-1234-123456789abc',
      name: 'alice.night',
      networkId: 'undeployed' as const,
      source: '34'.repeat(32),
      bridge: '56'.repeat(32),
      target: '78'.repeat(32),
      asset: 'NIGHT' as const,
      amount: '4',
      providerId: `midnames:${'12'.repeat(32)}`,
      namespace: 'night' as const,
      operations: ['withdraw_unshielded_with_jubjub', 'deposit_unshielded'] as const,
    };
    const leg = { hash: 'ab'.repeat(32), identifiers: ['00' + 'cd'.repeat(32)] };
    const deposit = { hash: 'ef'.repeat(32), identifiers: ['01' + '12'.repeat(32)] };
    const beforeSubmit = { height: 7, hash: 'ab'.repeat(32) };
    const scan = {
      status: 'ABSENT_AFTER_TTL' as const,
      beforeSubmit,
      finalized: { height: 8, hash: 'cd'.repeat(32), timestamp: 100 },
      expiresAt: new Date(99).toISOString(),
      scannedBlocks: 2,
      indexerOriginalPresent: false,
      releaseAuthorized: false as const,
    };
    let message = '';
    const previous = window.confirm;
    window.confirm = (text) => {
      message = text ?? '';
      return true;
    };
    try {
      const approved = await reviewTerminalDepositPage(
        { stage() {} } as unknown as Parameters<typeof reviewTerminalDepositPage>[0],
        () => {},
        original,
        leg,
        deposit,
        original,
        scan,
      );
      return { approved, message };
    } finally {
      window.confirm = previous;
    }
  });
  assert.equal(terminalReview.approved, true);
  assert.match(terminalReview.message, /Saved deposit: ef/);
  assert.match(terminalReview.message, /Originally reviewed recipient ACC: 78/);
  assert.match(terminalReview.message, /Absent through finalized block: 8/);
  assert.match(terminalReview.message, /never a new withdrawal or a redirected payment/);
  const heldInlineStatus = await page.evaluate(async () => {
    const resultUrl = '/src/midnames/night-send-page-result.ts';
    const { inlineNamedNightResultStatus } = (await import(
      resultUrl
    )) as typeof import('../src/midnames/night-send-page-result.js');
    const inline = document.querySelector<HTMLElement>('#named-night-status');
    if (!inline) throw new Error('Named NIGHT inline status is missing.');
    const previous = inline.textContent;
    try {
      const detail =
        'The saved NIGHT deposit remains held. Terminal absence could not be verified.';
      inline.textContent =
        inlineNamedNightResultStatus(
          {
            phase: 'deposit-pending',
            withdrawal: { hash: 'ab'.repeat(32), identifiers: [] },
            deposit: { hash: 'ef'.repeat(32), identifiers: [] },
          },
          detail,
          true,
        ) ?? previous;
      return inline.textContent;
    } finally {
      inline.textContent = previous;
    }
  });
  assert.match(heldInlineStatus, /remains held.*Terminal absence could not be verified/);
  if (candidate) {
    assert.equal(await page.locator('#withdraw').isVisible(), false);
    assert.equal(await page.locator('#withdraw').isDisabled(), true);
    assert.match(
      await page.locator('#account-withdraw-unavailable').innerText(),
      /does not offer a wallet-address withdrawal/,
    );
  }
  await page
    .locator('#named-night-status')
    .getByText(/No named NIGHT payment/)
    .waitFor();
  assert.equal(await page.locator('#sendNamedNight').isEnabled(), true);
  assert.equal(await page.locator('#inspectNightTerminal').isHidden(), true);

  if (candidate) {
    const fencePage = await context.newPage();
    try {
      await fencePage.goto(origin);
      const fenced = await fencePage.evaluate(
        async ({ accountAddress, registryAddress, bindingId, manifestSha256 }) => {
          const depositUrl = '/src/wallet/night-deposit.ts';
          const journalUrl = '/src/midnames/night-send-journal.ts';
          const fenceUrl = '/src/wallet/night-deposit-fence.ts';
          const { checkedDeviceNightDepositRequest } = (await import(
            depositUrl
          )) as typeof import('../src/wallet/night-deposit.js');
          const { openBrowserNightSendJournal } = (await import(
            journalUrl
          )) as typeof import('../src/midnames/night-send-journal.js');
          const { exactFencedNightDeposit } = (await import(
            fenceUrl
          )) as typeof import('../src/wallet/night-deposit-fence.js');
          const scope = {
            networkId: 'undeployed' as const,
            source: accountAddress,
            credentialId: '01'.repeat(32),
            bindingId,
            manifestSha256,
          };
          const bridge = '56'.repeat(32);
          const target = '78'.repeat(32);
          const withdrawal = { hash: 'ab'.repeat(32), identifiers: ['00' + 'cd'.repeat(32)] };
          const deposit = { hash: 'ef'.repeat(32), identifiers: ['01' + '12'.repeat(32)] };
          const output = {
            transactionHash: withdrawal.hash,
            intentHash: '34'.repeat(32),
            outputNo: 0,
            owner: bridge,
            type: '00'.repeat(32),
            value: 4n,
          };
          const parsed = checkedDeviceNightDepositRequest({
            scope,
            target,
            output,
            proven: Uint8Array.of(1),
          });
          const journal = await openBrowserNightSendJournal(indexedDB, scope);
          try {
            await journal.createIntent({
              requestId: '12345678-1234-1234-1234-123456789abc',
              networkId: 'undeployed',
              source: accountAddress,
              bridge,
              target,
              asset: 'NIGHT',
              amount: '4',
              name: 'alice.night',
              providerId: `midnames:${registryAddress}`,
              namespace: 'night',
              operations: ['withdraw_unshielded_with_jubjub', 'deposit_unshielded'],
            });
            await journal.fenceLeg('withdraw', withdrawal);
            await journal.fenceLeg('deposit', deposit);
            return {
              preserved:
                parsed.scope.bindingId === bindingId &&
                parsed.scope.manifestSha256 === manifestSha256,
              fenced: await exactFencedNightDeposit(
                parsed.scope,
                deposit,
                output,
                target,
                indexedDB,
              ),
            };
          } finally {
            journal.close();
          }
        },
        {
          accountAddress: account,
          registryAddress: registry,
          bindingId: binding,
          manifestSha256: manifest,
        },
      );
      assert.deepEqual(fenced, { preserved: true, fenced: true });
    } finally {
      await fencePage.close();
    }
    await assertNightRepairRace(context, origin, binding, manifest, registry);
    await openAccount();
    await page
      .locator('#named-night-status')
      .filter({ hasText: /Reconcile those originals/ })
      .waitFor();
    const savedDeposit = await page.locator('#named-night-status').innerText();
    assert.match(savedDeposit, new RegExp(`Withdrawal ${'ab'.repeat(32)}`));
    assert.match(savedDeposit, new RegExp(`deposit ${'ef'.repeat(32)}`));
    assert.match(savedDeposit, /Reconcile those originals/);
    assert.doesNotMatch(savedDeposit, /No deposit transaction was submitted/);
    assert.equal(
      await page.locator('#sendNamedNight').textContent(),
      'Resume original NIGHT payment',
    );
    assert.equal(await page.locator('#inspectNightTerminal').isHidden(), true);
    await page.evaluate(async (source) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('mn-passport:night-send', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('active', 'readwrite');
        const store = tx.objectStore('active');
        const key = JSON.stringify(['undeployed', source]);
        const request = store.get(key);
        request.onsuccess = () => {
          store.put(
            {
              ...request.result,
              depositEvidence: {
                beforeSubmit: { height: 7, hash: 'ab'.repeat(32) },
                sealedOriginal: {
                  version: 1,
                  nonce: new Uint8Array(12).fill(1),
                  ciphertext: new Uint8Array(17).fill(2),
                },
              },
            },
            key,
          );
        };
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
      db.close();
    }, account);
    await openAccount();
    assert.equal(await page.locator('#inspectNightTerminal').isVisible(), true);
    assert.equal(await page.locator('#inspectNightTerminal').isDisabled(), true);
    await page.addInitScript((hash) => {
      (window as Window & { __fixtureFailedNightHash?: string }).__fixtureFailedNightHash = hash;
    }, 'ef'.repeat(32));
    await openAccount();
    await page
      .locator('#named-night-status')
      .filter({ hasText: /original NIGHT deposit/ })
      .waitFor();
    assert.match(await page.locator('#named-night-status').innerText(), /indexed as FAILURE/);
    assert.equal(
      await page.locator('#sendNamedNight').textContent(),
      'Review failed NIGHT deposit repair',
    );
  }

  await page.evaluate(
    async ({ accountAddress, registryAddress, candidate, binding, manifest }) => {
      const scope = ['undeployed', accountAddress];
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('mn-passport:night-send', 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const intent = {
        requestId: '12345678-1234-1234-1234-123456789abc',
        networkId: 'undeployed',
        source: accountAddress,
        bridge: '56'.repeat(32),
        target: '78'.repeat(32),
        asset: 'NIGHT',
        amount: '4',
        name: 'alice.night',
        providerId: `midnames:${registryAddress}`,
        namespace: 'night',
        operations: ['withdraw_unshielded_with_jubjub', 'deposit_unshielded'],
      };
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('active', 'readwrite');
        tx.objectStore('active').put(
          {
            version: 1,
            credentialId: '01'.repeat(32),
            ...(candidate && { bindingId: binding, manifestSha256: manifest }),
            intent,
            ownerStartedAt: new Date().toISOString(),
          },
          JSON.stringify(scope),
        );
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
      db.close();
    },
    { accountAddress: account, registryAddress: registry, candidate, binding, manifest },
  );

  await openAccount();
  await page
    .locator('#named-night-status')
    .getByText(/no saved transaction ID/)
    .waitFor();
  assert.equal(await page.locator('#sendNamedNight').isDisabled(), true);
  assert.match(
    await page.locator('#named-night-status').innerText(),
    /cannot be retried automatically/,
  );
  const screenshots = process.env.PASSPORT_NIGHT_PAGE_SCREENSHOT_DIR;
  if (screenshots) {
    await mkdir(screenshots, { recursive: true });
    await page
      .locator('#account-named-night')
      .screenshot({ path: join(screenshots, 'desktop.png') });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.locator('#account-named-night').isVisible(), true);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  assert.ok(overflow <= 1, `Named NIGHT page overflows the mobile viewport by ${overflow}px.`);
  await page.locator('#named-night-status').scrollIntoViewIfNeeded();
  const statusBounds = await page.locator('#named-night-status').boundingBox();
  assert.ok(statusBounds && statusBounds.y >= 0 && statusBounds.y < 844);
  if (screenshots) {
    await page
      .locator('#account-named-night')
      .screenshot({ path: join(screenshots, 'mobile.png') });
    await page.locator('#named-night-status').screenshot({ path: join(screenshots, 'status.png') });
  }
  if (engine === 'chromium') {
    // Two Chrome processes and two mock-passkey stores: one user's original
    // must not suppress the other user's named payment or survive as its ID.
    const peerBrowser = await chromium.launch({
      executablePath:
        process.env.CHROME_BIN ??
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      headless: true,
    });
    const sender = await browser.newPage();
    const receiver = await peerBrowser.newPage();
    const pairOrigin = 'http://localhost:5173';
    for (const profile of [sender, receiver])
      await profile.context().route(`${pairOrigin}/**`, async (route) => {
        const request = new URL(route.request().url());
        const response = await route.fetch({
          url: `${origin}${request.pathname}${request.search}`,
        });
        await route.fulfill({ response });
      });
    sender.on('pageerror', (error) => errors.push(`sender: ${error.message}`));
    receiver.on('pageerror', (error) => errors.push(`receiver: ${error.message}`));
    const senderAddress = '34'.repeat(32);
    const receiverAddress = '35'.repeat(32);
    const openMockAccount = async (profile: typeof sender, peer: boolean) => {
      const url = `${pairOrigin}/?mockPasskey${peer ? '&peer' : ''}`;
      await profile.goto(url);
      await profile
        .locator('#status')
        .filter({ hasText: /^Ready\./ })
        .waitFor({ state: 'attached' });
      const credential = await profile.evaluate(async () => {
        const created = await navigator.credentials.create({
          publicKey: {
            challenge: new Uint8Array(32).fill(7),
            rp: { id: location.hostname, name: 'Passport synthetic browser test' },
            user: {
              id: new Uint8Array(16).fill(3),
              name: 'synthetic user',
              displayName: 'Synthetic user',
            },
            pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
            authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
            attestation: 'none',
          },
        });
        if (!created || !(navigator.credentials as CredentialsContainer & { mock?: boolean }).mock)
          throw new Error('The dev mock passkey was not installed.');
        const id = Array.from(new Uint8Array((created as PublicKeyCredential).rawId), (byte) =>
          byte.toString(16).padStart(2, '0'),
        ).join('');
        const assertion = (await navigator.credentials.get({
          publicKey: {
            challenge: new Uint8Array(32).fill(8),
            rpId: location.hostname,
            allowCredentials: [{ type: 'public-key', id: (created as PublicKeyCredential).rawId }],
            userVerification: 'required',
            extensions: { prf: { eval: { first: new Uint8Array(32).fill(9) } } },
          },
        })) as PublicKeyCredential | null;
        const prf = assertion?.getClientExtensionResults().prf?.results?.first;
        if (!prf || !(assertion.response as AuthenticatorAssertionResponse).signature.byteLength)
          throw new Error('The dev mock did not sign and derive a PRF output.');
        localStorage.setItem('fixture-credential-id', id);
        const prfBytes =
          prf instanceof ArrayBuffer
            ? new Uint8Array(prf)
            : new Uint8Array(prf.buffer, prf.byteOffset, prf.byteLength);
        return { id, prf: Array.from(prfBytes).join(',') };
      });
      await profile.locator('#create').click();
      await profile.locator('#account-tab-withdraw').click();
      await profile.locator('#account-named-night').waitFor({ state: 'visible' });
      return { credential, url };
    };
    const saveOriginal = async (
      profile: typeof sender,
      source: string,
      target: string,
      credentialId: string,
      name: string,
      requestId: string,
    ) =>
      profile.evaluate(
        async ({ source, target, credentialId, name, requestId, binding, manifest, registry }) => {
          const journalUrl = '/src/midnames/night-send-journal.ts';
          const { openBrowserNightSendJournal } = (await import(
            journalUrl
          )) as typeof import('../src/midnames/night-send-journal.js');
          const journal = await openBrowserNightSendJournal(indexedDB, {
            networkId: 'undeployed',
            source,
            credentialId,
            ...(binding === 'acc-s3r1.1-zkir036' && {
              bindingId: binding,
              manifestSha256: manifest,
            }),
          });
          try {
            await journal.createIntent({
              requestId,
              networkId: 'undeployed',
              source,
              bridge: '56'.repeat(32),
              target,
              asset: 'NIGHT',
              amount: '4',
              name,
              providerId: `midnames:${registry}`,
              namespace: 'night',
              operations: ['withdraw_unshielded_with_jubjub', 'deposit_unshielded'],
            });
          } finally {
            journal.close();
          }
        },
        { source, target, credentialId, name, requestId, binding, manifest, registry },
      );
    try {
      const first = await openMockAccount(sender, false);
      const second = await openMockAccount(receiver, true);
      assert.notEqual(first.credential.id, second.credential.id);
      assert.notEqual(first.credential.prf, second.credential.prf);
      const stores = await Promise.all(
        [sender, receiver].map((profile) =>
          profile.evaluate(
            () => JSON.parse(localStorage.getItem('passport-dev:mock-passkey:v1') ?? '[]').length,
          ),
        ),
      );
      assert.deepEqual(stores, [1, 1]);
      await saveOriginal(
        sender,
        senderAddress,
        receiverAddress,
        first.credential.id,
        'receiver.night',
        '12345678-1234-1234-1234-123456789abc',
      );
      assert.match(
        await receiver.locator('#named-night-status').innerText(),
        /No named NIGHT payment/,
      );
      assert.equal(await receiver.locator('#sendNamedNight').isEnabled(), true);
      await saveOriginal(
        receiver,
        receiverAddress,
        senderAddress,
        second.credential.id,
        'sender.night',
        '22345678-1234-1234-1234-123456789abc',
      );
      for (const [profile, expected, other] of [
        [sender, 'receiver.night', 'sender.night'],
        [receiver, 'sender.night', 'receiver.night'],
      ] as const) {
        await profile.reload();
        await profile
          .locator('#status')
          .filter({ hasText: /^Ready\./ })
          .waitFor({ state: 'attached' });
        await reveal(profile, '#open');
        await profile.locator('#open').click();
        await profile.locator('#account-tab-withdraw').click();
        const saved = await profile.locator('#named-night-status').innerText();
        assert.match(saved, new RegExp(expected.replace('.', '\\.')));
        assert.doesNotMatch(saved, new RegExp(other.replace('.', '\\.')));
        assert.match(saved, /no saved transaction ID/);
        assert.equal(await profile.locator('#sendNamedNight').isDisabled(), true);
      }
    } finally {
      await sender.close();
      await receiver.close();
      await peerBrowser.close();
    }
  }
  assert.deepEqual(errors, []);
  console.log(
    `Midnames named NIGHT ${binding} ${engine} page and original recovery${engine === 'chromium' ? ' with two-Chrome mock-passkey isolation' : ''}: PASS`,
  );
} finally {
  await browser?.close();
  await server.close();
}
