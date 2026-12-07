import assert from 'node:assert/strict';

/** @typedef {{intentHash:string, outputNo:number}} ResourceNightInput */
/** @typedef {{oldNullifier:bigint}} ResourceDustSpend */
/** @typedef {{guaranteedUnshieldedOffer?: {inputs: readonly ResourceNightInput[]}, dustActions?: {spends: readonly ResourceDustSpend[]}}} ResourceIntent */
/** @typedef {{intents?: ReadonlyMap<number, ResourceIntent>}} ResourceTransaction */

/** @param {ResourceTransaction} tx */
function transactionResources(tx) {
  const night = new Set();
  const dust = new Set();
  for (const [, intent] of tx.intents ?? []) {
    for (const input of intent.guaranteedUnshieldedOffer?.inputs ?? [])
      night.add(`${input.intentHash}:${input.outputNo}`);
    for (const spend of intent.dustActions?.spends ?? []) {
      assert.equal(typeof spend.oldNullifier, 'bigint');
      dust.add(spend.oldNullifier.toString());
    }
  }
  return { night, dust };
}

/** The stale-state probe must change the ACC, not double-spend its candidate's inputs. */
/** @param {ResourceTransaction} original @param {ResourceTransaction} competing */
export function assertIndependentResources(original, competing) {
  const a = transactionResources(original);
  const b = transactionResources(competing);
  assert.ok(a.night.size > 0, 'Saved deposit has no NIGHT input.');
  assert.ok(b.night.size > 0, 'Competing deposit has no NIGHT input.');
  assert.ok(a.dust.size > 0, 'Saved deposit has no DUST spend.');
  assert.ok(b.dust.size > 0, 'Competing deposit has no DUST spend.');
  assert.ok(
    [...a.night].every((id) => !b.night.has(id)),
    'Competing NIGHT input overlaps.',
  );
  assert.ok(
    [...a.dust].every((id) => !b.dust.has(id)),
    'Competing DUST spend overlaps.',
  );
}
