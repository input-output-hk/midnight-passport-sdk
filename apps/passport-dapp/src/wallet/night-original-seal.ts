import type { NightSendLeg } from '../midnames/night-send.js';
import type { BrowserNightSendScope } from '../midnames/night-send-journal.js';
import { validNightCredentialHex } from '../midnames/night-send-credential.js';

const HEX = /^[a-f0-9]{64}$/;
const ID = /^[a-f0-9]{66}$/;
const MAX_RAW_BYTES = 4 * 1024 * 1024;
const SALT = new TextEncoder().encode('mn-passport/night-original-seal/v1');
const INFO = new TextEncoder().encode('wallet-held NIGHT deposit original');

function ownedBytes(value: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(new ArrayBuffer(value.length));
  copy.set(value);
  return copy;
}

export interface NightOriginalSealContext {
  readonly scope: BrowserNightSendScope;
  readonly target: string;
  readonly original: NightSendLeg;
}

/** Ciphertext can be retained by the page without exposing the signed original. */
export interface SealedNightOriginal {
  readonly version: 1;
  readonly nonce: Uint8Array;
  readonly ciphertext: Uint8Array;
}

/** Copy untrusted worker or IndexedDB bytes before inspecting or retaining them. */
export function checkedSealedNightOriginal(value: unknown): SealedNightOriginal {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid sealed NIGHT original.');
  const row = value as Record<string, unknown>;
  if (
    row.version !== 1 ||
    !(row.nonce instanceof Uint8Array) ||
    row.nonce.length !== 12 ||
    !(row.ciphertext instanceof Uint8Array) ||
    row.ciphertext.length < 17 ||
    row.ciphertext.length > MAX_RAW_BYTES + 16
  )
    throw new Error('Invalid sealed NIGHT original.');
  return {
    version: 1,
    nonce: ownedBytes(row.nonce),
    ciphertext: ownedBytes(row.ciphertext),
  };
}

function exactContext(input: NightOriginalSealContext): Uint8Array {
  const { scope, target, original } = input;
  if (
    scope.networkId !== 'undeployed' ||
    !HEX.test(scope.source) ||
    !validNightCredentialHex(scope.credentialId) ||
    !HEX.test(target) ||
    !HEX.test(original.hash) ||
    !Array.isArray(original.identifiers) ||
    original.identifiers.length === 0 ||
    original.identifiers.length > 32 ||
    original.identifiers.some((id) => !ID.test(id)) ||
    new Set(original.identifiers).size !== original.identifiers.length
  )
    throw new Error('Invalid NIGHT original seal context.');
  return new TextEncoder().encode(
    JSON.stringify([
      'mn-passport-night-original-v1',
      scope.networkId,
      scope.source,
      scope.credentialId,
      scope.bindingId ?? null,
      scope.manifestSha256 ?? null,
      target,
      original.hash,
      original.identifiers,
    ]),
  );
}

/** Derive a nonextractable, purpose-separated key while the wallet seed is still available. */
export async function nightOriginalSealKey(seed: Uint8Array): Promise<CryptoKey> {
  if (!(seed instanceof Uint8Array) || seed.length !== 64)
    throw new Error('Invalid wallet seed for NIGHT original sealing.');
  const copied = ownedBytes(seed);
  let material: CryptoKey;
  try {
    material = await crypto.subtle.importKey('raw', copied, 'HKDF', false, ['deriveKey']);
  } finally {
    copied.fill(0);
  }
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: SALT, info: INFO },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function sealNightOriginal(
  key: CryptoKey,
  raw: Uint8Array,
  context: NightOriginalSealContext,
): Promise<SealedNightOriginal> {
  if (!(raw instanceof Uint8Array) || raw.length === 0 || raw.length > MAX_RAW_BYTES)
    throw new Error('Invalid NIGHT original bytes.');
  const associatedData = exactContext(context);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: ownedBytes(nonce), additionalData: ownedBytes(associatedData) },
      key,
      ownedBytes(raw),
    ),
  );
  return { version: 1, nonce, ciphertext };
}

/** Decrypt only after the selected wallet and all original IDs match the saved context. */
export async function openNightOriginal(
  key: CryptoKey,
  sealed: SealedNightOriginal,
  context: NightOriginalSealContext,
): Promise<Uint8Array> {
  const checked = checkedSealedNightOriginal(sealed);
  const associatedData = exactContext(context);
  return new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: ownedBytes(checked.nonce),
        additionalData: ownedBytes(associatedData),
      },
      key,
      ownedBytes(checked.ciphertext),
    ),
  );
}
