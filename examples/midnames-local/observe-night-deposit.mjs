// Read-only, exact-original diagnostic. An absent indexer row is unresolved,
// never proof that a wallet output can be spent again.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFinalizedNightObservation } from '../../apps/passport-dapp/src/midnames/night-finality.ts';

const hex64 = /^[a-f0-9]{64}$/;
const identifier = /^[a-f0-9]{66}$/;
const [originalFile, target, output] = process.argv.slice(2);
assert.ok(originalFile && isAbsolute(originalFile), 'Pass an absolute original JSON path.');
assert.ok(target && hex64.test(target), 'Pass the exact recipient ACC address.');
assert.ok(output && isAbsolute(output), 'Pass a fresh absolute private receipt path.');
assert.equal(statSync(dirname(output)).mode & 0o077, 0, 'Receipt directory must be private.');
const original = JSON.parse(readFileSync(originalFile, 'utf8'));
assert.ok(original && hex64.test(original.hash), 'Invalid original hash.');
assert.ok(
  Array.isArray(original.identifiers) &&
    original.identifiers.length > 0 &&
    original.identifiers.length <= 32 &&
    original.identifiers.every((id) => identifier.test(id)) &&
    new Set(original.identifiers).size === original.identifiers.length,
  'Invalid original identifiers.',
);
const indexer = process.env.MN_INDEXER_URL;
const node = process.env.MN_NODE_URL;
for (const [label, raw] of [
  ['indexer', indexer],
  ['node', node],
]) {
  assert.ok(typeof raw === 'string' && raw.length > 0, `Set MN_${label.toUpperCase()}_URL.`);
  const url = new URL(raw);
  assert.ok(
    url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname),
    `Native ${label} must be an explicit loopback endpoint.`,
  );
  if (label === 'indexer')
    assert.equal(url.pathname, '/api/v4/graphql', 'Use the explicit Indexer API v4 path.');
}
const observed = await readFinalizedNightObservation(indexer, node, original);
let result = 'UNRESOLVED';
let block;
let segments;
let depositIntent;
if (observed) {
  const intents = [...(observed.transaction.intents ?? [])];
  assert.equal(intents.length, 2, 'The original is not the supported two-intent deposit.');
  const actions = intents.flatMap(([id, intent]) =>
    (intent.actions ?? []).map((action) => ({ id, action })),
  );
  assert.equal(actions.length, 1, 'The original is not a single-call NIGHT deposit.');
  assert.equal(actions[0].action.entryPoint, 'deposit_unshielded');
  assert.equal(actions[0].action.address, target);
  depositIntent = actions[0].id;
  const feeIntent = intents.find(([id]) => id !== depositIntent)?.[1];
  assert.ok(
    feeIntent &&
      (feeIntent.actions?.length ?? 0) === 0 &&
      feeIntent.dustActions?.spends.length > 0 &&
      !feeIntent.guaranteedUnshieldedOffer &&
      !feeIntent.fallibleUnshieldedOffer,
    'The original has an unsupported fee intent.',
  );
  assert.equal(
    intents.find(([id]) => id === depositIntent)?.[1].guaranteedUnshieldedOffer != null,
    true,
  );
  assert.equal(
    intents.find(([id]) => id === depositIntent)?.[1].fallibleUnshieldedOffer == null,
    true,
  );
  result = observed.status;
  block = { hash: observed.blockHash, height: observed.blockHeight };
  if (observed.segments != null) {
    assert.ok(Array.isArray(observed.segments) && observed.segments.length <= 33);
    segments = observed.segments.map((value) => {
      assert.ok(
        value &&
          Number.isSafeInteger(value.id) &&
          value.id >= 0 &&
          typeof value.success === 'boolean',
      );
      return { id: value.id, success: value.success };
    });
    assert.equal(new Set(segments.map(({ id }) => id)).size, segments.length);
  }
}
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const receipt = {
  schemaVersion: 1,
  kind: 'exact-native-night-deposit-status-observation',
  observedAt: new Date().toISOString(),
  sourceHead: git('rev-parse', 'HEAD'),
  sourceTree: git('rev-parse', 'HEAD^{tree}'),
  sourceDirty: git('status', '--porcelain') !== '',
  originalHash: original.hash,
  identifiers: original.identifiers,
  target,
  indexerUrl: indexer,
  nodeUrl: node,
  indexerOrigin: new URL(indexer).origin,
  nodeOrigin: new URL(node).origin,
  result,
  ...(block && { block }),
  ...(depositIntent !== undefined && { depositIntent }),
  ...(segments && { segments }),
  limits:
    result === 'UNRESOLVED'
      ? 'No exact node-finalized indexer result was observed; absence is not terminal failure or permission to retry.'
      : 'The indexed transaction bytes and IDs match the original, and its block is node-canonical and finalized. PARTIAL_SUCCESS needs separate segment interpretation before repair.',
};
writeFileSync(output, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
console.log(JSON.stringify({ result, block: block ?? null }));
