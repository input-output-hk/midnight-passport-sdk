import assert from 'node:assert/strict';
import test from 'node:test';
import {
  retryableBeforeSubmit,
  setupRefusalBeforeSubmit,
} from '../scripts/midnames-demo-wallets-policy.mjs';

const intent = () => ({
  status: 'intent',
  label: 'claim-lane-1',
  transactions: {},
  submissions: [],
});

test('a provider setup failure before any submit keeps the same wallet retryable', () => {
  const first = intent();
  assert.equal(setupRefusalBeforeSubmit(first), true);
  const refusal = {
    ...first,
    status: 'pre-submit-refused',
    reconciliation: { outcome: 'setup-failed-before-submit' },
  };
  assert.deepEqual(refusal, {
    ...first,
    status: 'pre-submit-refused',
    reconciliation: { outcome: 'setup-failed-before-submit' },
  });
  assert.equal(first.status, 'intent');
  assert.equal(retryableBeforeSubmit(first), false);
  assert.equal(retryableBeforeSubmit(refusal), true);
  assert.equal(
    retryableBeforeSubmit({
      ...refusal,
      reconciliation: { outcome: 'proving-failed-before-submit' },
    }),
    true,
  );
});

test('a recorded submit or transaction keeps the original fenced', () => {
  for (const changed of [
    { submissions: ['recorded-tx'] },
    { transactions: { nightSplit: 'recorded-tx' } },
  ]) {
    const unsafe = { ...intent(), ...changed };
    assert.equal(setupRefusalBeforeSubmit(unsafe), false);
    assert.equal(
      retryableBeforeSubmit({
        ...unsafe,
        status: 'pre-submit-refused',
        reconciliation: { outcome: 'setup-failed-before-submit' },
      }),
      false,
    );
  }
});

test('unknown or incomplete records cannot authorize a retry', () => {
  for (const invalid of [
    null,
    {},
    { ...intent(), submissions: undefined },
    { ...intent(), transactions: undefined },
    { ...intent(), status: 'sent-or-unknown' },
  ]) {
    assert.equal(setupRefusalBeforeSubmit(invalid), false);
    assert.equal(retryableBeforeSubmit(invalid), false);
  }
  assert.equal(
    retryableBeforeSubmit({
      ...intent(),
      status: 'pre-submit-refused',
      reconciliation: { outcome: 'unknown-after-submit' },
    }),
    false,
  );
});
