#!/usr/bin/env node
// One-command local Passport demo: pin and prepare the ACC, then reuse the
// existing service runner so its startup order and cleanup stay authoritative.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demoSigningEnvironment } from './demo-signing.mjs';
import { sharedSponsorLease } from './midnight-shared-sponsor-lease.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const binding = JSON.parse(
  readFileSync(join(root, 'packages/contract/acc-binding-v2.generated.json'), 'utf8'),
);
const revision = binding.source.revision;
const manifestPin = binding.manifestSha256;
const candidateBinding = JSON.parse(
  readFileSync(join(root, 'packages/contract/acc-versions.generated.json'), 'utf8'),
).versions['acc-s3r1.1-zkir036'];
const demoBindingId = process.env.PASSPORT_BINDING_ID ?? binding.id;
if (demoBindingId !== binding.id && demoBindingId !== 'acc-s3r1.1-zkir036')
  throw new Error('demo: unknown ACC binding');
if (
  demoBindingId === 'acc-s3r1.1-zkir036' &&
  (process.env.PASSPORT_CANDIDATE_LOCAL !== '1' ||
    !process.env.PASSPORT_ARTEFACT_DIR ||
    process.env.VITE_MIDNAMES_REGISTRY_PROFILE !== 'standalone-0.35')
)
  throw new Error('demo: provisional ACC requires explicit local candidate assets and registry');
const demoManifestPin =
  demoBindingId === binding.id ? manifestPin : candidateBinding.manifestSha256;
const keyPort = 8788;
const oldRecipientPort = 8788;
const mixedRecipient = process.env.VITE_MIDNAMES_NIGHT_MIXED_RECIPIENT === '1';
if (
  mixedRecipient &&
  (demoBindingId !== 'acc-s3r1.1-zkir036' ||
    process.env.VITE_MIDNAMES_NIGHT_RECIPIENT_SERVICE_URL !==
      `http://127.0.0.1:${oldRecipientPort}` ||
    !process.env.PASSPORT_REGISTRY_FILE ||
    !isAbsolute(process.env.PASSPORT_REGISTRY_FILE))
)
  throw new Error('demo: mixed recipient route requires the exact local candidate and old service');
const fundingPortText = process.env.PASSPORT_FUNDING_PORT ?? '8789';
const fundingPort = Number(fundingPortText);
if (!/^[1-9][0-9]*$/.test(fundingPortText) || fundingPort < 1024 || fundingPort > 65535)
  throw new Error('demo: PASSPORT_FUNDING_PORT must be a port from 1024 to 65535');

/** @typedef {{ command: string, arm: 'p256' | 'jubjub', armExplicit?: true, keyService: boolean, funding: boolean, open: boolean, mockPasskey: boolean, passportRepo?: string, contractDir?: string, account?: string, color?: string, amount?: string, requestId?: string, help?: boolean }} DemoOptions */

/** @param {string[]} argv @returns {DemoOptions} */
export function parseArgs(argv) {
  const args = [...argv];
  const first = args[0];
  const command = first && !first.startsWith('-') ? (args.shift() ?? 'up') : 'up';
  if (!['up', 'setup', 'check', 'fund'].includes(command))
    throw new Error(`unknown command: ${command}`);
  /** @type {DemoOptions} */
  const options = {
    command,
    arm: 'p256',
    keyService: true,
    funding: false,
    open: false,
    mockPasskey: false,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--passport-repo' || arg === '--contract-dir') {
      const value = args[++i];
      if (!value || value.startsWith('--')) throw new Error(`${arg} needs a directory`);
      options[arg === '--passport-repo' ? 'passportRepo' : 'contractDir'] = resolve(value);
    } else if (
      arg === '--account' ||
      arg === '--color' ||
      arg === '--amount' ||
      arg === '--request-id'
    ) {
      const value = args[++i];
      if (!value || value.startsWith('--')) throw new Error(`${arg} needs a value`);
      if (arg === '--account') options.account = value;
      else if (arg === '--color') options.color = value;
      else if (arg === '--amount') options.amount = value;
      else options.requestId = value;
    } else if (arg === '--arm') {
      const value = args[++i];
      if (value !== 'p256' && value !== 'jubjub') throw new Error('--arm needs p256 or jubjub');
      options.arm = value;
      options.armExplicit = true;
    } else if (arg === '--no-key-service') options.keyService = false;
    else if (arg === '--funding') options.funding = true;
    else if (arg === '--open') options.open = true;
    else if (arg === '--mock-passkey') options.mockPasskey = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else throw new Error(`unknown option: ${arg}`);
  }
  return options;
}

const usage = `Usage: nix develop -c node scripts/demo.mjs [up|setup|check|fund] [options]

  up                 Prepare the pinned ACC, then start the key service,
                     localnet, sponsor/prover backend and browser page.
  setup              Prepare and verify the ACC without starting services.
  check              Check Nix and required app ports; check owned Docker memory
                     or the selected shared stack's read-only endpoint profile.
  fund               Deposit an allowlisted asset into a deployed ACC through
                     the running funding service; requires the four flags below.

  --passport-repo X  Local checkout of midnightntwrk/passport (or PASSPORT_REPO).
  --contract-dir X   Reuse a previously compiled ACC tree (or PASSPORT_CONTRACT_DIR).
  --no-key-service   Skip the optional standalone key server on port 8788.
  --funding          Start the separate funding service on PASSPORT_FUNDING_PORT (default 8789).
  --mock-passkey     Use the dev-only mock-passkey URL.
  --arm X            Browser account arm: p256 (default) or jubjub (create/open preview).
  --open             Open the demo URL in the default browser.
  --account HEX      Fund command: deployed ACC address (32 bytes).
  --color HEX        Fund command: allowlisted asset color (32 bytes).
  --amount N         Fund command: positive decimal amount.
  --request-id UUID  Fund command: stable idempotency key for retries.

Ctrl-C stops only the processes and localnet containers started by this run.
`;

/** @param {string} command @param {string[]} args @param {{ cwd?: string, env?: NodeJS.ProcessEnv, capture?: boolean }} [options] */
function run(command, args, { cwd = root, env = process.env, capture = false } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with ${result.status}`);
  return result.stdout ?? '';
}

/** @param {DemoOptions} options */
function preparedContract(options) {
  const explicit =
    options.contractDir ?? (options.passportRepo ? undefined : process.env.PASSPORT_CONTRACT_DIR);
  if (explicit) return resolve(explicit);
  const repo = options.passportRepo ?? process.env.PASSPORT_REPO;
  if (!repo) throw new Error('pass --passport-repo /path/to/passport (or set PASSPORT_REPO)');
  const output = run(join(root, 'experiments/acc-0.35/fetch-acc.sh'), [revision], {
    env: { ...process.env, PASSPORT_REPO: resolve(repo) },
    capture: true,
  });
  process.stdout.write(output);
  const dir = output.trim().split('\n').at(-1);
  if (!dir || !existsSync(dir)) throw new Error('ACC export did not return a contract directory');
  return resolve(dir);
}

/** @param {string} contractDir */
export function manifestStatus(contractDir) {
  const file = join(contractDir, 'contracts/managed/account/compiler/contract-manifest.json');
  if (!existsSync(file)) return 'missing';
  const actual = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (actual !== manifestPin)
    throw new Error(`ACC manifest differs from the pinned ${binding.id} binding: ${actual}`);
  return 'pinned';
}

/** @param {DemoOptions} options */
function prepare(options) {
  run('bash', [join(root, 'experiments/acc-0.35/guard.sh')]);
  const contractDir = preparedContract(options);
  if (manifestStatus(contractDir) === 'missing') {
    console.log('demo: compiling the pinned ACC and its keys (first run takes tens of minutes)');
    run(join(root, 'experiments/acc-0.35/compile.sh'), [contractDir, 'full']);
    if (manifestStatus(contractDir) !== 'pinned')
      throw new Error('ACC compilation produced no manifest');
  } else {
    console.log(`demo: reusing the pinned ACC at ${contractDir}`);
  }
  const artefactDir = join(contractDir, 'contracts/managed/account');
  const keyManifest = JSON.parse(
    readFileSync(join(artefactDir, 'compiler/contract-manifest.json'), 'utf8'),
  );
  const keyFiles = Object.entries(keyManifest.keys ?? {}).filter(([name]) =>
    name.endsWith('.prover'),
  );
  if (keyFiles.length !== binding.roster.length)
    throw new Error(`ACC key roster is incomplete (${keyFiles.length}/${binding.roster.length})`);
  console.log('demo: verifying the pinned key hashes and restoring any missing keys');
  run('node', [
    join(root, 'packages/contract/bin/restore-acc-keys.mjs'),
    '--binding',
    binding.id,
    '--source',
    artefactDir,
    '--output',
    join(artefactDir, 'keys'),
  ]);
  if (process.env.MIDNIGHT_STACK === 'shared-ledger9') {
    console.log('demo: preparing the reference client for the shared release ledger');
    run('node', [join(root, 'experiments/acc-0.35/prepare-ledger9-client.mjs'), contractDir]);
  } else if (!existsSync(join(contractDir, 'node_modules'))) {
    console.log('demo: installing the reference client dependencies');
    run('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: contractDir });
  }
  console.log('demo: installing and building the SDK');
  run('pnpm', ['install', '--frozen-lockfile']);
  run('pnpm', ['run', 'build']);
  return contractDir;
}

/** @param {number} port */
async function freePort(port) {
  await new Promise((resolveReady, reject) => {
    const probe = createServer();
    probe.once('error', () => reject(new Error(`port ${port} is occupied`)));
    probe.listen(port, '127.0.0.1', () => probe.close(resolveReady));
  });
}

/** @param {DemoOptions} options */
async function check(options) {
  run('bash', [join(root, 'experiments/acc-0.35/guard.sh')]);
  if ((process.env.MIDNIGHT_STACK ?? 'undeployed') === 'undeployed') {
    const memory = Number(
      run('docker', ['info', '--format', '{{.MemTotal}}'], { capture: true }).trim(),
    );
    const minimum = Number(process.env.ACC_MIN_DOCKER_GIB ?? '24');
    if (!Number.isFinite(memory) || memory < minimum * 1024 ** 3)
      throw new Error(`Docker needs at least ${minimum} GiB for P-256 proofs`);
  }
  run('bash', [join(root, 'scripts/prototype-up.sh'), '--check']);
  if (options.keyService) await freePort(keyPort);
  if (mixedRecipient && !options.keyService) await freePort(oldRecipientPort);
  if (options.funding) {
    if (!['undeployed', 'shared-ledger9'].includes(process.env.MIDNIGHT_STACK ?? 'undeployed'))
      throw new Error('--funding requires an eligible local Ledger 9 stack');
    for (const name of [
      'PASSPORT_FUNDING_TOKEN_FILE',
      'PASSPORT_FUNDING_ASSETS_FILE',
      'PASSPORT_FUNDING_SEED_FILE',
    ]) {
      if (!process.env[name] || !existsSync(process.env[name]))
        throw new Error(`--funding requires an existing ${name}`);
    }
    const seedPath = process.env.PASSPORT_FUNDING_SEED_FILE;
    if (!seedPath) throw new Error('--funding requires PASSPORT_FUNDING_SEED_FILE');
    const seedStat = statSync(seedPath);
    if (!seedStat.isFile() || (seedStat.mode & 0o077) !== 0 || seedStat.uid !== process.getuid?.())
      throw new Error('--funding needs a private dedicated wallet seed file');
    const seed = readFileSync(seedPath, 'utf8').trim();
    if (!/^[0-9a-f]{64}$/.test(seed) || seed === '0'.repeat(63) + '1')
      throw new Error('--funding needs a non-genesis dedicated wallet seed');
    await freePort(fundingPort);
  }
  console.log('demo: toolchain, Docker memory and ports are ready');
}

/** @param {string} command @param {string[]} args @param {NodeJS.ProcessEnv} env */
function spawnOwned(command, args, env) {
  const child = spawn(command, args, { cwd: root, env, stdio: 'inherit', detached: true });
  child.on('error', (error) => console.error(`demo: ${command}: ${error.message}`));
  return child;
}

const stopRequests = new WeakSet();
/** @param {import('node:child_process').ChildProcess | undefined} child */
function stopOwned(child, group = true) {
  if (
    child?.pid &&
    !stopRequests.has(child) &&
    child.exitCode === null &&
    child.signalCode === null
  ) {
    try {
      process.kill(group ? -child.pid : child.pid, 'SIGTERM');
      stopRequests.add(child);
    } catch {
      /* already exited */
    }
  }
}

/** A signalled shared launcher owns the sponsor lease until its drain exits.
 * @param {import('node:child_process').ChildProcess | undefined} child */
function waitForOwnedExit(child, timeoutMs = 45_000) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    const onExit = () => {
      clearTimeout(timer);
      resolve(undefined);
    };
    const timer = setTimeout(() => {
      console.error(
        'demo: still waiting for the shared launcher to drain; preserve its sponsor lease',
      );
    }, timeoutMs);
    child.once('exit', onExit);
  });
}

/** The old proof service directly owns its wallet and exits zero only after its drain.
 * @param {import('node:child_process').ChildProcess} child */
async function waitForOldRecipientExit(child) {
  if (child.exitCode === null && child.signalCode === null) await waitForOwnedExit(child);
  if (child.exitCode !== 0)
    throw new Error('demo: old recipient service did not drain; preserve the sponsor lease');
}

/** @param {import('node:child_process').ChildProcess} child */
async function waitForKeyService(child) {
  for (let attempt = 0; attempt < 900; attempt++) {
    if (child.exitCode !== null || child.signalCode !== null)
      throw new Error('key service exited before readiness');
    try {
      const response = await fetch(`http://127.0.0.1:${keyPort}/healthz`, {
        signal: AbortSignal.timeout(1000),
      });
      if (response.ok) return;
    } catch {
      /* restoring or verifying keys */
    }
    await new Promise((done) => setTimeout(done, 1000));
  }
  throw new Error('key service did not become ready within 15 minutes');
}

/** @param {import('node:child_process').ChildProcess} child */
async function waitForFundingService(child) {
  for (let attempt = 0; attempt < 180; attempt++) {
    if (child.exitCode !== null || child.signalCode !== null)
      throw new Error('funding service exited before readiness');
    try {
      const response = await fetch(`http://127.0.0.1:${fundingPort}/healthz`, {
        signal: AbortSignal.timeout(1000),
      });
      if (response.ok) return;
    } catch {
      /* verifying keys or syncing the dedicated wallet */
    }
    await new Promise((done) => setTimeout(done, 1000));
  }
  throw new Error('funding service did not become ready within 3 minutes');
}

/** @param {import('node:child_process').ChildProcess} child */
async function waitForOldRecipientService(child) {
  for (let attempt = 0; attempt < 900; attempt++) {
    if (child.exitCode !== null || child.signalCode !== null)
      throw new Error('old recipient service exited before readiness');
    try {
      const response = await fetch(`http://127.0.0.1:${oldRecipientPort}/healthz`, {
        signal: AbortSignal.timeout(1000),
      });
      if (response.ok) {
        const health = await response.json();
        if (
          !health ||
          typeof health !== 'object' ||
          !('bindingId' in health) ||
          !('manifestSha256' in health) ||
          health.bindingId !== binding.id ||
          health.manifestSha256 !== manifestPin
        )
          throw new Error('Old recipient service has the wrong artifact binding.');
        return;
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('wrong artifact binding')) throw error;
    }
    await new Promise((done) => setTimeout(done, 1000));
  }
  throw new Error('old recipient service did not become ready within 15 minutes');
}

/** @param {DemoOptions} options */
export async function fund(options) {
  if (!options.account || !/^[0-9a-f]{64}$/.test(options.account))
    throw new Error('fund needs --account as 32-byte lowercase hex');
  if (!options.color || !/^[0-9a-f]{64}$/.test(options.color))
    throw new Error('fund needs --color as 32-byte lowercase hex');
  if (!options.amount || !/^[1-9][0-9]*$/.test(options.amount))
    throw new Error('fund needs --amount as a positive decimal');
  if (
    !options.requestId ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
      options.requestId,
    )
  )
    throw new Error('fund needs --request-id as a lowercase UUID');
  const tokenFile = process.env.PASSPORT_FUNDING_TOKEN_FILE;
  if (!tokenFile) throw new Error('fund needs PASSPORT_FUNDING_TOKEN_FILE');
  const token = readFileSync(tokenFile, 'utf8').trim();
  const base = process.env.PASSPORT_FUNDING_URL ?? `http://127.0.0.1:${fundingPort}`;
  const endpoint = new URL(base);
  if (
    endpoint.protocol !== 'https:' &&
    !(
      endpoint.protocol === 'http:' &&
      ['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname)
    )
  )
    throw new Error('PASSPORT_FUNDING_URL must use HTTPS or loopback HTTP');
  const health = await fetch(new URL('/healthz', endpoint), { signal: AbortSignal.timeout(5000) });
  if (!health.ok) throw new Error(`funding service is not ready (${health.status})`);
  const config = /** @type {{ networkId: string, bindingId: string, manifestSha256: string }} */ (
    await health.json()
  );
  if (config.bindingId !== demoBindingId || config.manifestSha256 !== demoManifestPin)
    throw new Error('funding service binding differs from the demo pin');
  const response = await fetch(new URL('/v1/faucet/fund', endpoint), {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(180_000),
    body: JSON.stringify({
      requestId: options.requestId,
      networkId: config.networkId,
      bindingId: config.bindingId,
      manifestSha256: config.manifestSha256,
      accountAddress: options.account,
      color: options.color,
      amount: options.amount,
    }),
  });
  const result =
    /** @type {{ error?: string, requestId?: string, txId?: string, creditedBalance?: string }} */ (
      await response.json()
    );
  if (response.status !== 200)
    throw new Error(`funding refused (${response.status}): ${result.error ?? 'unknown'}`);
  if (result.requestId !== options.requestId || !result.txId || !result.creditedBalance)
    throw new Error('funding service returned an invalid confirmation');
  console.log(
    `demo: ACC ${options.account} credited to ${result.creditedBalance}; transaction ${result.txId}`,
  );
  return result;
}

/** @param {import('node:child_process').ChildProcess} child */
async function waitForPage(child) {
  for (let attempt = 0; attempt < 1800; attempt++) {
    if (child.exitCode !== null || child.signalCode !== null)
      throw new Error('demo stack exited before the page was ready');
    try {
      const response = await fetch('http://localhost:5173/', {
        signal: AbortSignal.timeout(1000),
      });
      if (response.ok) return;
    } catch {
      /* localnet, service or page still starting */
    }
    await new Promise((done) => setTimeout(done, 1000));
  }
  throw new Error('demo page did not become ready within 30 minutes');
}

/** @param {DemoOptions} options */
async function up(options) {
  if (demoBindingId !== binding.id && options.keyService)
    throw new Error(
      'demo: provisional ACC uses the verified service assets, not the stable key server',
    );
  const signing = demoSigningEnvironment(options, process.env);
  await check(options);
  const contractDir = prepare(options);
  const artefactDir = join(contractDir, 'contracts/managed/account');
  /** @type {NodeJS.ProcessEnv} */
  const env = {
    ...process.env,
    PASSPORT_CONTRACT_DIR: contractDir,
    PASSPORT_MANIFEST_SHA256: demoManifestPin,
    ...signing,
    ...(options.funding ? { PASSPORT_DEMO_FUNDING_ENABLED: '1' } : {}),
  };
  /** @type {import('node:child_process').ChildProcess | undefined} */
  let keys;
  /** @type {import('node:child_process').ChildProcess | undefined} */
  let prototype;
  /** @type {import('node:child_process').ChildProcess | undefined} */
  let funding;
  /** @type {import('node:child_process').ChildProcess | undefined} */
  let oldRecipient;
  /** @type {() => void} */
  let requestStop = () => {};
  const stopping = new Promise((resolve) => {
    requestStop = () => resolve(130);
  });
  const cleanup = () => {
    stopOwned(funding);
    stopOwned(keys);
    stopOwned(oldRecipient, false);
    // With no old wallet to drain, the shared launcher can stop immediately.
    if (!oldRecipient) stopOwned(prototype, process.env.MIDNIGHT_STACK !== 'shared-ledger9');
    requestStop();
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
  try {
    if (options.keyService) {
      console.log('demo: verifying the key cache and starting the key service');
      keys = spawnOwned('node', [join(root, 'apps/passport-key-service/src/main.mjs')], {
        ...env,
        PASSPORT_KEY_DIR: join(artefactDir, 'keys'),
        PASSPORT_KEY_HOST: '127.0.0.1',
        PASSPORT_KEY_PORT: String(keyPort),
      });
      await waitForKeyService(keys);
    }
    const url = `http://localhost:5173/${options.mockPasskey ? '?mockPasskey' : ''}`;
    console.log('demo: starting localnet, backend and page');
    if (options.keyService)
      console.log(`demo: standalone key service ready at http://127.0.0.1:${keyPort}`);
    const mainChild = spawnOwned('bash', [join(root, 'scripts/prototype-up.sh')], env);
    prototype = mainChild;
    await waitForPage(mainChild);
    if (mixedRecipient) {
      // Launch the service itself, so its exit status proves its wallet drain.
      oldRecipient = spawnOwned(
        'node',
        [
          '--import',
          join(root, 'apps/passport-service/node_modules/tsx/dist/loader.mjs'),
          join(root, 'apps/passport-service/src/main.ts'),
        ],
        {
          ...env,
          PASSPORT_SERVICE_PORT: String(oldRecipientPort),
          PASSPORT_BINDING_ID: binding.id,
          PASSPORT_MANIFEST_SHA256: manifestPin,
          PASSPORT_ARTEFACT_DIR: artefactDir,
          PASSPORT_CANDIDATE_LOCAL: '0',
          PASSPORT_COMPAT_PROVER: '0',
          PASSPORT_REGISTRY_FILE: `${env.PASSPORT_REGISTRY_FILE}.old-recipient`,
        },
      );
      await waitForOldRecipientService(oldRecipient);
      console.log(
        `demo: old recipient proof service ready at http://127.0.0.1:${oldRecipientPort}`,
      );
    }
    if (options.funding) {
      // The owned cold stack starts in prototype-up. Wait for its funding wallet
      // before declaring the demo ready; early page reads receive retryable 503.
      console.log('demo: starting the dedicated ACC funding wallet');
      funding =
        process.env.PASSPORT_NODE_SOURCE_LOADER === '1'
          ? spawnOwned(
              'node',
              [
                '--experimental-transform-types',
                '--experimental-loader',
                join(root, 'scripts/passport-source-loader.mjs'),
                join(root, 'apps/passport-funding-service/src/main.ts'),
              ],
              env,
            )
          : spawnOwned('pnpm', ['prototype:funding-service'], env);
      await waitForFundingService(funding);
      console.log(`demo: funding service ready at http://127.0.0.1:${fundingPort}`);
    }
    console.log(`demo: ready at ${url}`);
    if (options.open) {
      const opener = process.platform === 'darwin' ? 'open' : 'xdg-open';
      // The page may need a few seconds; opening early lets the browser wait for Vite.
      const opened = spawn(opener, [url], { stdio: 'ignore', detached: true });
      opened.on('error', (error) =>
        console.error(`demo: could not open browser: ${error.message}`),
      );
      opened.unref();
    }
    const mainExit = new Promise((done) => {
      /** @param {number | null} code @param {NodeJS.Signals | null} signal */
      const exited = (code, signal) => done(signal ? 130 : (code ?? 1));
      mainChild.once('exit', exited);
      if (mainChild.exitCode !== null || mainChild.signalCode !== null)
        exited(mainChild.exitCode, mainChild.signalCode);
    });
    const status = await Promise.race([mainExit, stopping]);
    if (status !== 0 && status !== 130) process.exitCode = status;
  } finally {
    stopOwned(funding);
    stopOwned(keys);
    stopOwned(oldRecipient, false);
    try {
      // The old service shares the sponsor wallet. A failed drain retains the
      // shared launcher's lease instead of admitting another wallet session.
      if (oldRecipient) await waitForOldRecipientExit(oldRecipient);
      // The shared launcher drains its own service before releasing the lease.
      stopOwned(prototype, process.env.MIDNIGHT_STACK !== 'shared-ledger9');
      if (process.env.MIDNIGHT_STACK === 'shared-ledger9') {
        await waitForOwnedExit(prototype);
        if (
          env.PASSPORT_REGISTRY_FILE &&
          !env.PASSPORT_SPONSOR_SEED &&
          !env.PASSPORT_SPONSOR_SEED_FILE
        )
          sharedSponsorLease('check', env.PASSPORT_REGISTRY_FILE);
      }
    } finally {
      process.off('SIGINT', cleanup);
      process.off('SIGTERM', cleanup);
    }
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    process.stdout.write(usage);
    return;
  }
  if (options.command === 'check') await check(options);
  else if (options.command === 'setup') prepare(options);
  else if (options.command === 'fund') await fund(options);
  else await up(options);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(`demo: ${error.message}`);
    process.exitCode = 1;
  });
}
