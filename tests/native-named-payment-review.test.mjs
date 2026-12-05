import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  expectedNamedPaymentCeremony,
  expectedNamedPaymentReview,
  namedPaymentBridgeAddress,
  namedPaymentSnapshot,
  nativeNamedPaymentReviewGuard,
} from '../scripts/qualification/native-named-payment-review.mjs';

const bridge = '12'.repeat(32);
/** @returns {import('../scripts/qualification/native-named-payment-review.mjs').NativeNamedPaymentSnapshot} */
function fixture() {
  const raw = {
    name: 'yurii.night',
    networkId: 'undeployed',
    sourceBindingId: 'acc-s3r1.1-zkir036',
    recipientBindingId: 'acc-s3r1.1-zkir036',
    candidateManifestSha256: 'ef'.repeat(32),
    registry: '34'.repeat(32),
    source: 'ab'.repeat(32),
    target: 'cd'.repeat(32),
    bridge,
    recipientAddress: namedPaymentBridgeAddress('undeployed', bridge),
    amount: '1',
    freshBalance: '33',
    operations: ['withdraw_unshielded_with_jubjub', 'deposit_unshielded'],
    requestId: 'a1234567-a123-4123-8123-a123456789ab',
    flowId: 'b1234567-a123-4123-8123-a123456789ab',
    authorization: 'JubJub owner',
  };
  return {
    ...raw,
    ceremonies: [
      {
        purpose: 'derive-keys',
        attempt: 1,
        title: 'Passkey request 1 · Send NIGHT by name',
        details: expectedNamedPaymentCeremony(raw),
      },
    ],
  };
}

/** @param {string} message @param {string} [type] @param {()=>Promise<unknown>} [onAccept] */
function fakeDialog(message, type = 'confirm', onAccept = async () => {}) {
  /** @type {string[]} */
  const actions = [];
  return {
    actions,
    type: () => type,
    message: () => message,
    async accept() {
      actions.push('accept');
      await onAccept();
    },
    async dismiss() {
      actions.push('dismiss');
    },
  };
}

/** @param {import('../scripts/qualification/native-named-payment-review.mjs').NativeNamedPaymentSnapshot} snapshot @param {Partial<import('../scripts/qualification/native-named-payment-review.mjs').NativeCeremonyView>} [changes] */
function fakeCeremony(snapshot, changes = {}) {
  const step = snapshot.ceremonies[0];
  assert.ok(step);
  return {
    ...step,
    rpId: 'localhost',
    flowId: snapshot.flowId,
    ceremonyId: 'c1234567-a123-4123-8123-a123456789ab',
    continueEnabled: true,
    ...changes,
  };
}

test('one complete route and its exact known ceremony are accepted once', async () => {
  const snapshot = fixture();
  /** @type {Array<import('../scripts/qualification/native-named-payment-review.mjs').ReviewObservation>} */
  const writes = [];
  const guard = nativeNamedPaymentReviewGuard(snapshot, async (entry) => {
    writes.push(entry);
  });
  const dialog = fakeDialog(expectedNamedPaymentReview(snapshot));
  guard.arm();
  assert.equal(await guard.dialog(dialog), true);
  assert.deepEqual(dialog.actions, ['accept']);
  let continued = 0;
  assert.equal(
    await guard.ceremony(
      fakeCeremony(snapshot),
      async () => continued++,
      async () => {},
    ),
    true,
  );
  guard.assertComplete();
  assert.equal(continued, 1);
  assert.deepEqual(
    writes.map((row) => row.type),
    ['confirm', 'ceremony'],
  );
  assert.equal(guard.observations().length, 1);
  assert.equal(guard.observations()[0]?.requestId, snapshot.requestId);
});

test('every changed or incomplete displayed route is declined before dialog acceptance', async () => {
  const snapshot = fixture();
  const exact = expectedNamedPaymentReview(snapshot);
  /** @type {Array<[string,string,string]>} */
  const substitutions = [
    ['name', 'yurii.night', 'someone.night'],
    ['network', 'Network: undeployed', 'Network: preview'],
    ['registry', snapshot.registry, '56'.repeat(32)],
    ['source binding', snapshot.sourceBindingId, 'acc-s3r1.1'],
    ['recipient binding', 'Recipient binding: acc-s3r1.1-zkir036', 'Recipient binding: acc-s3r1.1'],
    ['source', snapshot.source, '78'.repeat(32)],
    ['target', snapshot.target, '90'.repeat(32)],
    ['bridge', snapshot.bridge, 'ef'.repeat(32)],
    ['amount', 'Amount: 1 NIGHT', 'Amount: 2 NIGHT'],
    ['balance', 'Fresh source balance: 33', 'Fresh source balance: 32'],
    ['operation', 'deposit_unshielded', 'transfer_unshielded'],
    ['request', snapshot.requestId, 'd1234567-a123-4123-8123-a123456789ab'],
    ['missing', 'Device wallet bridge: ' + snapshot.bridge + '\n', ''],
    ['extra', exact, exact + '\nAnother destination may be used.'],
  ];
  for (const [label, from, to] of substitutions) {
    const text = label === 'extra' ? to : exact.replace(from, to);
    assert.notEqual(text, exact, label);
    const guard = nativeNamedPaymentReviewGuard(snapshot, async () => {});
    guard.arm();
    const dialog = fakeDialog(text);
    assert.equal(await guard.dialog(dialog), false, label);
    assert.deepEqual(dialog.actions, ['dismiss'], label);
    assert.throws(() => guard.assertHealthy(), /Unexpected, changed or duplicate/, label);
  }
});

test('a prompt before arming, wrong dialog type, and duplicate prompt are default denied', async () => {
  const snapshot = fixture();
  const exact = expectedNamedPaymentReview(snapshot);
  /** @type {Array<[boolean,string]>} */
  const cases = [
    [false, 'confirm'],
    [true, 'alert'],
  ];
  for (const [armed, type] of cases) {
    const guard = nativeNamedPaymentReviewGuard(snapshot, async () => {});
    if (armed) guard.arm();
    const dialog = fakeDialog(exact, type);
    assert.equal(await guard.dialog(dialog), false);
    assert.deepEqual(dialog.actions, ['dismiss']);
    assert.throws(() => guard.assertHealthy());
  }
  let release = () => {};
  const acceptedLater = new Promise((resolve) => (release = () => resolve(undefined)));
  const guard = nativeNamedPaymentReviewGuard(snapshot, async () => {});
  guard.arm();
  const first = fakeDialog(exact, 'confirm', () => acceptedLater);
  const firstResult = guard.dialog(first);
  await new Promise((resolve) => setImmediate(resolve));
  const second = fakeDialog(exact);
  assert.equal(await guard.dialog(second), false);
  assert.deepEqual(second.actions, ['dismiss']);
  release();
  assert.equal(await firstResult, true);
  assert.deepEqual(first.actions, ['accept']);
  assert.throws(() => guard.assertHealthy(), /duplicate/);
});

test('unknown, changed and repeated ceremonies are declined before continue', async () => {
  const snapshot = fixture();
  for (const changes of [
    { purpose: 'sign' },
    { attempt: 2 },
    { rpId: 'evil.example' },
    { flowId: 'd1234567-a123-4123-8123-a123456789ab' },
    { details: fakeCeremony(snapshot).details.replace(snapshot.target, 'ef'.repeat(32)) },
    { continueEnabled: false },
  ]) {
    const guard = nativeNamedPaymentReviewGuard(snapshot, async () => {});
    guard.arm();
    assert.equal(await guard.dialog(fakeDialog(expectedNamedPaymentReview(snapshot))), true);
    let continued = 0;
    let declined = 0;
    assert.equal(
      await guard.ceremony(
        fakeCeremony(snapshot, changes),
        async () => continued++,
        async () => declined++,
      ),
      false,
    );
    assert.equal(continued, 0);
    assert.equal(declined, 1);
    assert.throws(() => guard.assertHealthy(), /ceremony/);
  }
  const guard = nativeNamedPaymentReviewGuard(snapshot, async () => {});
  guard.arm();
  assert.equal(await guard.dialog(fakeDialog(expectedNamedPaymentReview(snapshot))), true);
  assert.equal(
    await guard.ceremony(
      fakeCeremony(snapshot),
      async () => {},
      async () => {},
    ),
    true,
  );
  let declined = 0;
  assert.equal(
    await guard.ceremony(
      fakeCeremony(snapshot),
      async () => assert.fail('repeat approved'),
      async () => declined++,
    ),
    false,
  );
  assert.equal(declined, 1);
  assert.throws(() => guard.assertComplete());
});

test('the browser ceremony adapter continues exact details and cancels changed details', async () => {
  const snapshot = fixture();
  for (const changed of [false, true]) {
    const view = fakeCeremony(snapshot);
    /** @type {Record<string, {textContent?:string,hasAttribute?:(name:string)=>boolean}>} */
    const fields = {
      'ceremony-title': { textContent: view.title },
      'ceremony-details': {
        textContent: changed ? view.details + '\nChanged recipient.' : view.details,
      },
      'ceremony-continue': { hasAttribute: () => false },
    };
    /** @type {Record<string,string>} */
    const attributes = {
      'data-purpose': view.purpose,
      'data-attempt': String(view.attempt),
      'data-rp-id': view.rpId,
      'data-flow-id': view.flowId,
      'data-ceremony-id': view.ceremonyId,
    };
    /** @type {string[]} */
    const clicks = [];
    /** @param {string} id */
    const getElementById = (id) => fields[id];
    /** @param {string} name */
    const getAttribute = (name) => attributes[name];
    const page = {
      /** @param {string} selector */
      locator(selector) {
        return {
          /** @param {(element:unknown)=>unknown} callback */
          async evaluate(callback) {
            assert.equal(selector, '#ceremony-dialog');
            assert.equal(typeof callback, 'function');
            return callback({
              ownerDocument: { getElementById },
              getAttribute,
            });
          },
          async click() {
            clicks.push(selector);
          },
        };
      },
    };
    const guard = nativeNamedPaymentReviewGuard(snapshot, async () => {});
    guard.arm();
    assert.equal(await guard.dialog(fakeDialog(expectedNamedPaymentReview(snapshot))), true);
    assert.equal(
      await guard.handleVisibleCeremony(
        /** @type {import('../scripts/qualification/native-named-payment-review.mjs').NativePage} */ (
          /** @type {unknown} */ (page)
        ),
      ),
      !changed,
    );
    assert.deepEqual(clicks, [changed ? '#ceremony-cancel' : '#ceremony-continue']);
    if (changed) assert.throws(() => guard.assertHealthy());
    else guard.assertComplete();
  }
});

test('missing snapshot fields, inconsistent bridge address, and failed durable write refuse', async () => {
  const snapshot = fixture();
  for (const changed of [
    { registry: undefined },
    { recipientBindingId: undefined },
    { recipientAddress: 'midnight:wrong' },
    { operations: ['withdraw_unshielded_with_jubjub', 'transfer_unshielded'] },
    { freshBalance: '0' },
    { amount: '34' },
    { ceremonies: [] },
  ])
    assert.throws(() =>
      namedPaymentSnapshot(
        /** @type {import('../scripts/qualification/native-named-payment-review.mjs').NativeNamedPaymentSnapshot} */ ({
          ...snapshot,
          ...changed,
        }),
      ),
    );
  const guard = nativeNamedPaymentReviewGuard(snapshot, async () => {
    throw new Error('receipt unavailable');
  });
  guard.arm();
  const dialog = fakeDialog(expectedNamedPaymentReview(snapshot));
  assert.equal(await guard.dialog(dialog), false);
  assert.deepEqual(dialog.actions, ['dismiss']);
  assert.throws(() => guard.assertHealthy(), /receipt unavailable/);
});
