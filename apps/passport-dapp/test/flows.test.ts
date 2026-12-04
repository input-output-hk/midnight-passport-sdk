// The demo's flow table and text helpers (src/flows.ts): prompt counts per action, the stage
// definitions the progress bar and the log are built from, the connector-step map, and how an
// error reads to the person at the demo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPassportAccounts, portsFromSeams } from '@input-output-hk/mn-passport-account';
import type { PassportEvent } from '@input-output-hk/mn-passport-protocol';
import {
  ACTIVATION_ESTIMATE_S,
  DEPLOY_ESTIMATE_S,
  EVENT_STAGES,
  FLOWS,
  PASSKEY_PROMPTS,
  ROTATION_ESTIMATE_S,
  failedActionStatus,
  formatClock,
  formatDuration,
  knownAccAddress,
  plainError,
  promptCountText,
  promptLabel,
  promptsFor,
  type ActionId,
} from '../src/flows.ts';
import { shorten } from '../src/ui.ts';

const ACTIONS: readonly ActionId[] = [
  'unlockRoutine',
  'unlockOwner',
  'startSession',
  'endSession',
  'revokeSession',
  'create',
  'open',
  'openAt',
  'refresh',
  'holdings',
  'prepareJoiner',
  'roster',
  'grantRoster',
  'prepareGrantee',
  'issueGrant',
  'exportGrant',
  'spendGrant',
  'revokeGrant',
  'recoverGrants',
  'enrollDevice',
  'removeDevice',
  'rotate',
  'wallet',
  'walletDust',
  'walletRefresh',
  'fund',
  'withdraw',
  'sendNamedNight',
];

test('prompts per action, with and without an account open', () => {
  assert.deepEqual(promptsFor('create', false), [2, 3]);
  assert.deepEqual(
    promptsFor('create', true),
    [2, 3],
    'creating does not depend on an open account',
  );
  // The second prompt checks the encryption key, until it is rotated.
  assert.deepEqual(promptsFor('open', false), [1, 2]);
  assert.deepEqual(promptsFor('open', true), [1, 2]);
  assert.deepEqual(promptsFor('openAt', false), [1, 2]);
  assert.equal(promptsFor('refresh', true), 0);
  assert.equal(promptsFor('holdings', true), 1);
  assert.equal(promptsFor('prepareJoiner', false), 2);
  assert.equal(promptsFor('roster', true), 0);
  assert.equal(promptsFor('grantRoster', true), 0);
  assert.equal(promptsFor('prepareGrantee', false), 2);
  assert.equal(promptsFor('issueGrant', true), 1);
  assert.equal(promptsFor('exportGrant', true), 1);
  assert.equal(promptsFor('spendGrant', false), 1);
  assert.equal(promptsFor('revokeGrant', true), 1);
  assert.equal(promptsFor('recoverGrants', true), 1);
  assert.equal(promptsFor('enrollDevice', true), 1);
  assert.equal(promptsFor('removeDevice', true), 1);
  assert.equal(promptsFor('rotate', false), 1);
  assert.equal(promptsFor('rotate', true), 1);
  assert.equal(promptsFor('wallet', true), 1, 'pinned to the open account: one PRF prompt');
  assert.equal(promptsFor('wallet', false), 1, 'no account: combined discovery and PRF');
  assert.equal(promptsFor('walletRefresh', false), 0, 'refresh reuses the connected wallet');
  assert.equal(promptsFor('walletDust', false), 0, 'wallet DUST registration uses its own review');
  assert.equal(promptsFor('fund', true), 0, 'funding needs no passkey prompt');
  assert.equal(promptsFor('withdraw', true), 1, 'owner withdrawal needs passkey consent');
  assert.deepEqual(promptsFor('sendNamedNight', true), [0, 1]);
});

test('the prompt table has an entry for each action and nothing the actions do not use', () => {
  assert.deepEqual(Object.keys(PASSKEY_PROMPTS).sort(), [
    'create',
    'endSession',
    'enrollDevice',
    'exportGrant',
    'fund',
    'grantRoster',
    'holdings',
    'issueGrant',
    'open',
    'openAt',
    'prepareGrantee',
    'prepareJoiner',
    'recoverGrants',
    'refresh',
    'removeDevice',
    'revokeGrant',
    'revokeSession',
    'roster',
    'rotate',
    'sendNamedNight',
    'spendGrant',
    'startSession',
    'unlockOwner',
    'unlockRoutine',
    'walletDust',
    'walletRefresh',
    'walletWithAccount',
    'walletWithoutAccount',
    'withdraw',
  ]);
  for (const action of ACTIONS) {
    for (const open of [true, false]) {
      const n = promptsFor(action, open);
      const [min, max] = typeof n === 'number' ? [n, n] : n;
      assert.ok(
        Number.isInteger(min) &&
          min >=
            (action === 'endSession' ||
            action === 'fund' ||
            action === 'refresh' ||
            action === 'walletDust' ||
            action === 'walletRefresh' ||
            action === 'roster' ||
            action === 'grantRoster' ||
            action === 'sendNamedNight'
              ? 0
              : 1) &&
          max >= min,
        `${action} ${open}`,
      );
    }
  }
});

test('prompt counts read as numbers, ranges and a plural that follows the largest count', () => {
  assert.equal(promptCountText(2), '2');
  assert.equal(promptCountText([2, 3]), '2–3');
  assert.equal(promptCountText([2, 2]), '2');
  assert.equal(promptLabel(1), '1 passkey prompt');
  assert.equal(promptLabel(2), '2 passkey prompts');
  assert.equal(promptLabel([2, 3]), '2–3 passkey prompts');
  assert.equal(promptLabel([1, 1]), '1 passkey prompt');
  assert.equal(promptLabel([0, 1]), '0–1 passkey prompt');
  assert.equal(promptLabel(0), 'No passkey prompt');
  assert.equal(promptLabel([0, 0]), 'No passkey prompt');
  assert.equal(promptLabel(promptsFor('wallet', false)), '1 passkey prompt');
  assert.equal(promptLabel(promptsFor('create', true)), '2–3 passkey prompts');
});

test('every action has a flow with at least one stage, unique stage ids and a title and summary', () => {
  for (const action of ACTIONS) {
    const flow = FLOWS[action];
    assert.ok(flow.title.length > 0 && flow.summary.length > 0, action);
    assert.ok(flow.stages.length > 0, action);
    const ids = flow.stages.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length, `${action}: stage ids are unique`);
  }
});

test('create has five stages and only the deployment and the activation have an estimate', () => {
  const stages = FLOWS.create.stages;
  assert.deepEqual(
    stages.map((s) => s.id),
    ['passkey', 'prf', 'deploy', 'activate', 'read'],
  );
  assert.deepEqual(
    stages.map((s) => s.estimateMs),
    [undefined, undefined, DEPLOY_ESTIMATE_S * 1000, ACTIVATION_ESTIMATE_S * 1000, undefined],
  );
  assert.equal(DEPLOY_ESTIMATE_S, 180);
  assert.equal(ACTIVATION_ESTIMATE_S, 25);
  assert.match(stages[2]?.label ?? '', /10 waves/);
});

test('rotate reviews readers before its estimated submit stage; open and wallet are indeterminate', () => {
  assert.deepEqual(
    FLOWS.rotate.stages.map((stage) => stage.id),
    ['review', 'submit', 'read'],
  );
  assert.equal(FLOWS.rotate.stages[0]?.estimateMs, undefined);
  assert.equal(FLOWS.rotate.stages[1]?.estimateMs, ROTATION_ESTIMATE_S * 1000);
  assert.equal(ROTATION_ESTIMATE_S, 60);
  for (const action of ['open', 'wallet'] as const) {
    for (const stage of FLOWS[action].stages) assert.equal(stage.estimateMs, undefined, stage.id);
  }
});

test('the summaries explain deployment timing and rotation safety', () => {
  assert.match(FLOWS.create.summary, /about 3 min/);
  assert.match(FLOWS.rotate.summary, /read grants/);
  assert.match(FLOWS.rotate.summary, /surviving reader/);
});

test('the account is read at the end of create, open and rotate', () => {
  for (const action of ['create', 'open', 'openAt', 'rotate'] as const) {
    assert.equal(FLOWS[action].stages.at(-1)?.id, 'read', action);
  }
});

test('known ACC address validation happens before a passkey prompt', () => {
  const address = 'ab'.repeat(32);
  assert.equal(knownAccAddress(` ${address}\n`), address);
  for (const invalid of ['', 'ab'.repeat(31), 'AB'.repeat(32), `${address}0`, 'g'.repeat(64)]) {
    assert.throws(() => knownAccAddress(invalid), { name: 'InvalidAccountAddress' });
  }
});

test('every event that starts a stage maps to a stage of that action, in flow order', () => {
  for (const action of ACTIONS) {
    const ids = FLOWS[action].stages.map((s) => s.id);
    const indexes = Object.values(EVENT_STAGES[action]).map((id) => ids.indexOf(id));
    assert.ok(
      indexes.every((i) => i >= 0),
      `${action}: ${JSON.stringify(EVENT_STAGES[action])}`,
    );
    assert.deepEqual(
      indexes,
      [...indexes].sort((a, b) => a - b),
    );
  }
});

test('the real connector enters every create stage before the read, in order', async () => {
  const bytes = (n: number) => new Uint8Array(n).fill(1);
  const credential = {
    credentialId: bytes(1),
    publicKey: { x: 1n, y: 2n, identity: false as const },
    policy: { rp_id_hash: bytes(32), origin: bytes(21) },
  };
  const accounts = createPassportAccounts(
    portsFromSeams({
      networkId: 'undeployed',
      bindingId: 'acc-test',
      pureCircuits: {
        derive_boot_commitment_with_p256: () => bytes(32),
        derive_device_entry_with_p256: () => bytes(32),
        challenge_rotate_enc_key_with_p256: () => bytes(32),
      },
      passkey: {
        create: async () => credential,
        identify: async () => ({ credentialId: credential.credentialId, owns: () => true }),
        sign: async () => ({ authenticator_data: bytes(37), sig: { r: 1n, s: 2n } }),
      },
      chain: {
        deploy: async () => ({ address: 'ab'.repeat(32), txHashes: [] }),
        readLedger: async () => undefined,
        call: async () => ({ txHash: 'tx' }),
      },
      registry: { put: async () => {}, get: async () => undefined },
      random: bytes,
      encryptionKey: async () => bytes(32),
    }),
  );
  const events: PassportEvent[] = [];
  await accounts.createAccount({
    userName: 'u',
    retireAuthority: true,
    onEvent: (e) => events.push(e),
  });
  const entered = events.flatMap((e) =>
    e.phase === 'start' && EVENT_STAGES.create[e.step] ? [EVENT_STAGES.create[e.step]] : [],
  );
  assert.deepEqual(
    entered,
    FLOWS.create.stages.slice(0, -1).map((s) => s.id),
  );
});

test('an error carries its code, its message and a hint for each connector code', () => {
  const codes = [
    'UserCancelled',
    'UnsupportedAuthenticator',
    'AccountNotFound',
    'ArtefactIntegrity',
    'ProverUnavailable',
    'MutationUnsettled',
    'SponsorRejected',
    'NetworkMismatch',
    'InternalError',
  ];
  const hints = new Set<string>();
  for (const code of codes) {
    const err = plainError(Object.assign(new Error('detail'), { code }), 'http://svc');
    assert.equal(err.code, code);
    assert.equal(err.message, 'detail');
    assert.ok(err.hint.length > 0 && !/Unexpected error/.test(err.hint), code);
    hints.add(err.hint);
  }
  assert.equal(hints.size, codes.length, 'each code has its own hint');
});

test('a capacity-stopped create shows passkey and wave recovery in the visible status', () => {
  const capacity = plainError(
    { code: 'MutationUnsettled', message: 'The proof server is full.' },
    'http://svc',
  );
  const status = failedActionStatus('create', capacity, 'unknown', false);
  assert.match(status, /Keep this passkey and local site data/);
  assert.match(status, /operator must reconcile the original waves/);
  assert.doesNotMatch(status, /Keep the original IDs and reconcile in Audit/);
  assert.match(
    failedActionStatus('create', capacity, 'unknown', true),
    /Log in with the same passkey/,
  );
});

test('a proved named NIGHT pre-submit refusal gives a fresh-review path even if the run looks unknown', () => {
  const refusal = new Error(
    'The pinned adapter dispatched no NIGHT withdrawal. Fee preparation stopped at balance; wallet reservation cleanup is unconfirmed. Check the wallet fee state before another payment.',
  );
  refusal.name = 'NightOwnerPreSubmitRefused';
  const error = plainError(refusal, 'http://svc');
  assert.equal(error.hint, refusal.message);
  const status = failedActionStatus('sendNamedNight', error, 'unknown', false);
  assert.match(status, /dispatched no NIGHT withdrawal/);
  assert.match(status, /Fee preparation stopped at balance/);
  assert.match(status, /wallet reservation cleanup is unconfirmed/);
  assert.doesNotMatch(status, /outcome is unknown/);
});

test('an error with an unknown code, a name only, or no shape at all still reads', () => {
  const unknownCode = plainError(Object.assign(new Error('x'), { code: 'Weird' }), 'http://svc');
  assert.equal(unknownCode.code, 'Weird');
  assert.match(unknownCode.hint, /Unexpected error/);
  assert.equal(
    plainError(new TypeError('x'), 'http://svc').code,
    'TypeError',
    'the name stands in',
  );
  assert.equal(
    plainError({ code: 7, name: 'Named' }, 'u').code,
    'Named',
    'a non-string code is skipped',
  );
  assert.equal(plainError({ code: 7, name: 7 }, 'u').code, 'Error');
  assert.deepEqual(plainError('boom', 'u'), {
    code: 'Error',
    message: 'boom',
    hint: 'Unexpected error; see the message below.',
  });
  assert.equal(plainError(null, 'u').message, 'null');
  assert.equal(plainError(undefined, 'u').message, 'undefined');
  assert.equal(
    plainError(new Error(''), 'u').message,
    'Error',
    'an empty message falls back to the text of the error',
  );
  assert.equal(plainError({ message: 5 }, 'u').message, '[object Object]');
});

test('named payment refusals and provider outage have actionable, fixed hints', () => {
  for (const code of [
    'NightUnsupportedRoute',
    'NightNameUnavailable',
    'NightNameChanged',
    'NightSelfRecipient',
    'NightRecipientUnsupported',
    'NightSourceUnsupported',
    'NightInsufficientBalance',
  ]) {
    const result = plainError({ code, message: 'private detail' }, 'http://svc');
    assert.match(result.hint, /No payment was started/);
    assert.doesNotMatch(result.hint, /private detail|Unexpected/);
  }
  const outage = plainError(
    { name: 'PassportNameError', code: 'Unavailable', message: 'untrusted provider detail' },
    'http://svc',
  );
  assert.match(outage.hint, /could not be checked/);
  assert.doesNotMatch(outage.hint, /untrusted provider detail|free name/);
});

test('an unreachable service is explained with its address, whatever the code and the browser', () => {
  for (const message of [
    'Failed to fetch',
    'NetworkError when attempting to fetch resource.',
    'Load failed',
    '/deploy: the service is unreachable',
    'service /config is unreachable',
    'FAILED TO FETCH',
  ]) {
    const err = plainError(
      Object.assign(new Error(message), { code: 'InternalError' }),
      'http://localhost:8787',
    );
    assert.match(
      err.hint,
      /Could not reach the Passport service at http:\/\/localhost:8787/,
      message,
    );
    assert.equal(err.code, 'InternalError');
    assert.equal(err.message, message, 'the raw message is kept');
  }
  assert.doesNotMatch(
    plainError(new Error('prover answered 500'), 'http://svc').hint,
    /Could not reach/,
  );
});

test('the evidence of an error holds exactly code, message and hint, whatever the thrown object carries', () => {
  const thrown = Object.assign(new Error('boom'), {
    code: 'InternalError',
    cause: new Error('inner'),
    seed: 'must not travel',
    credentialId: Uint8Array.of(1, 2, 3),
  });
  const err = plainError(thrown, 'http://svc');
  assert.deepEqual(Object.keys(err).sort(), ['code', 'hint', 'message']);
  assert.ok(!JSON.stringify(err).includes('must not travel'));
});

test('durations read in seconds below a minute and in minutes and seconds from there', () => {
  assert.equal(formatDuration(0), '0.0 s');
  assert.equal(formatDuration(1_234), '1.2 s');
  assert.equal(formatDuration(9_900), '9.9 s');
  assert.equal(formatDuration(10_000), '10 s');
  assert.equal(formatDuration(59_000), '59 s');
  assert.equal(formatDuration(60_000), '1 min 00 s');
  assert.equal(formatDuration(61_000), '1 min 01 s');
  assert.equal(formatDuration(89_600), '1 min 30 s', 'rounded to the second');
  assert.equal(formatDuration(125_400), '2 min 05 s');
  assert.equal(formatDuration(3_600_000), '60 min 00 s');
});

test('the clock reads minutes and seconds, floors the second and never goes negative', () => {
  assert.equal(formatClock(0), '0:00');
  assert.equal(formatClock(999), '0:00');
  assert.equal(formatClock(1_000), '0:01');
  assert.equal(formatClock(61_000), '1:01');
  assert.equal(formatClock(180_000), '3:00');
  assert.equal(formatClock(600_000), '10:00');
  assert.equal(formatClock(3_599_999), '59:59');
  assert.equal(formatClock(-5_000), '0:00');
});

test('shorten keeps the ends of a long value and leaves a short one whole', () => {
  assert.equal(shorten('abcdefghijklmnopqrstuvwxyz'), 'abcdefgh…uvwxyz');
  assert.equal(
    shorten('abcdefghijklmno'),
    'abcdefghijklmno',
    'head + tail + 1 characters stay whole',
  );
  assert.equal(shorten('abcdefghijklmnop'), 'abcdefgh…klmnop');
  assert.equal(shorten('abc'), 'abc');
  assert.equal(shorten('', 2, 2), '');
  assert.equal(shorten('0123456789', 2, 2), '01…89');
});

test('post-submission errors retain only validated public transaction and grant identifiers', () => {
  const txHash = 'AB'.repeat(33);
  const grantId = 'cd'.repeat(32);
  const error = plainError(
    { code: 'GrantRosterUnsettled', message: 'unsettled', txHash, grantId, seed: 'secret' },
    'http://svc',
  );
  assert.deepEqual(error.submission, { txHash, grantId });
  assert.match(error.hint, /same transaction and reconcile/);
  assert.ok(!JSON.stringify(error).includes('secret'));
  for (const malformed of ['', 'x'.repeat(64), 'ab'.repeat(31), 'ab'.repeat(34)]) {
    assert.equal(
      plainError({ code: 'GrantRosterUnsettled', txHash: malformed, grantId }, '').submission,
      undefined,
    );
  }
  assert.deepEqual(plainError({ txHash: 'ab'.repeat(32), grantId: 'invalid' }, '').submission, {
    txHash: 'ab'.repeat(32),
  });
  assert.equal(plainError({ code: 'GrantRosterUnsettled', grantId }, '').submission, undefined);
});
