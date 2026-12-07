import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  nightOriginalSealKey,
  openNightOriginal,
  sealNightOriginal,
} from '../src/wallet/night-original-seal.js';

const scope = {
  networkId: 'undeployed' as const,
  source: 'a'.repeat(64),
  credentialId: 'b'.repeat(64),
  bindingId: 'acc-s3r1.1-zkir036',
  manifestSha256: 'c'.repeat(64),
};
const context = {
  scope,
  target: 'd'.repeat(64),
  original: { hash: 'e'.repeat(64), identifiers: ['00' + 'f'.repeat(64)] },
};

test('passkey wallet seed opens only the exact deposit original context after key recreation', async () => {
  const seed = new Uint8Array(64).fill(7);
  const raw = Uint8Array.of(1, 2, 3, 4, 5);
  const first = await nightOriginalSealKey(seed);
  const sealed = await sealNightOriginal(first, raw, context);
  seed.fill(0);
  const reopened = await nightOriginalSealKey(new Uint8Array(64).fill(7));
  assert.deepEqual(await openNightOriginal(reopened, sealed, context), raw);
  assert.equal(first.extractable, false);
  assert.equal(sealed.ciphertext.length, raw.length + 16);
  for (const changed of [
    { ...context, target: '0'.repeat(64) },
    { ...context, original: { ...context.original, hash: '1'.repeat(64) } },
    { ...context, original: { ...context.original, identifiers: ['00' + '1'.repeat(64)] } },
    { ...context, scope: { ...scope, credentialId: '2'.repeat(64) } },
    { ...context, scope: { ...scope, source: '3'.repeat(64) } },
    { ...context, scope: { ...scope, manifestSha256: '4'.repeat(64) } },
  ])
    await assert.rejects(openNightOriginal(reopened, sealed, changed));
  await assert.rejects(
    openNightOriginal(await nightOriginalSealKey(new Uint8Array(64).fill(8)), sealed, context),
  );
});

test('tampered or malformed ciphertext and invalid context refuse', async () => {
  const key = await nightOriginalSealKey(new Uint8Array(64).fill(9));
  const sealed = await sealNightOriginal(key, Uint8Array.of(9), context);
  const tampered = { ...sealed, ciphertext: Uint8Array.from(sealed.ciphertext) };
  tampered.ciphertext[0] = tampered.ciphertext[0]! ^ 1;
  await assert.rejects(openNightOriginal(key, tampered, context));
  await assert.rejects(openNightOriginal(key, { ...sealed, nonce: new Uint8Array(11) }, context));
  await assert.rejects(
    sealNightOriginal(key, Uint8Array.of(1), { ...context, target: 'not-an-acc' }),
  );
  await assert.rejects(nightOriginalSealKey(new Uint8Array(32)));
});
