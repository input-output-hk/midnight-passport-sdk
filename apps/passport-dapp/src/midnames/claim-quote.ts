import type { PassportAccount } from '@input-output-hk/mn-passport-protocol';
import {
  claimDigest,
  claimHex,
  claimName,
  type ClaimReceipt,
  type ClaimScope,
} from './claim-receipt.js';

export type ClaimDestination = Omit<ClaimScope, 'ownerCommitment'>;

export interface ClaimQuote extends ClaimDestination {
  readonly id: string;
  /** Registered domain owner_address, which receives later subdomain payments. */
  readonly sponsorAddress: string;
  /** Wallet allowed to supply the current claim's NIGHT inputs and receive change. */
  readonly sponsorPaymentAddress: string;
  readonly registryPayee: string;
  readonly night: string;
  readonly maximumDust: string;
  readonly expiresAt: number;
}

/** Host composition for the opt-in standalone claim preparation flow. */
export interface ClaimPreparation {
  quote(destination: ClaimDestination): Promise<unknown>;
  /** Optional host admission before owner proof, for registries with shared mutable state. */
  admit?(quote: ClaimQuote): Promise<void>;
  /** Owner-side proof generation without a sponsor write. */
  prove(quote: ClaimQuote, account: PassportAccount): Promise<OwnerProvedClaim>;
  prepare(quote: ClaimQuote, original: OwnerProvedClaim): Promise<unknown>;
  findPrepared(quote: ClaimQuote, ownerCommitment: string): Promise<unknown>;
  /** Read the exact local sponsor fence; absence proves this sponsor has not sent it. */
  dispatchStatus?(receipt: ClaimReceipt): Promise<'prepared' | 'sent-or-unknown' | 'retired'>;
  /** Local sponsor verifies and archives one expired preparation that was never sent. */
  retireExpiredUnsent?(receipt: ClaimReceipt): Promise<void>;
  /** Sponsor archives only an expired balance intent with no prepared or sent transaction. */
  retireExpiredUnprepared?(quote: ClaimQuote, ownerCommitment: string): Promise<void>;
  /** Sponsor archives an exact indexed failed original before browser release. */
  retireIndexedFailure?(receipt: ClaimReceipt): Promise<'failed' | 'claim-failed'>;
}

export interface OwnerProvedClaim {
  readonly ownerCommitment: string;
  readonly bytes: Uint8Array;
}

/** The sponsor durably refused this quote before recording any balance intent. */
export class ClaimPreIntentRefusal extends Error {}

/** The local sponsor already holds an original claim and cannot issue a new quote. */
export class ClaimSponsorBusy extends Error {}

/** Another browser owns the registry mutation turn; no proof or payment has started here. */
export class ClaimRegistryTurnBusy extends ClaimSponsorBusy {}

export function claimOwnerProof(value: OwnerProvedClaim): OwnerProvedClaim {
  if (
    !claimHex(value.ownerCommitment) ||
    !(value.bytes instanceof Uint8Array) ||
    value.bytes.length === 0 ||
    value.bytes.length > 1024 * 1024
  )
    throw new Error('Invalid owner-proved claim.');
  return { ownerCommitment: value.ownerCommitment, bytes: new Uint8Array(value.bytes) };
}

function positiveAmount(value: unknown): value is string {
  return (
    typeof value === 'string' && /^[1-9][0-9]{0,38}$/.test(value) && BigInt(value) < 1n << 128n
  );
}

export function claimDestination(value: unknown): ClaimDestination {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid claim destination.');
  const { networkId, registryAddress, accountAddress, name } = value as Record<string, unknown>;
  if (
    networkId !== 'undeployed' ||
    !claimHex(registryAddress) ||
    !claimHex(accountAddress) ||
    !claimName(name)
  )
    throw new Error('Invalid claim destination.');
  return { networkId, registryAddress, accountAddress, name };
}

export function claimQuote(value: unknown): ClaimQuote {
  const destination = claimDestination(value);
  const {
    id,
    sponsorAddress,
    sponsorPaymentAddress,
    registryPayee,
    night,
    maximumDust,
    expiresAt,
  } = value as Record<string, unknown>;
  if (
    !claimHex(id) ||
    !claimHex(sponsorAddress) ||
    !claimHex(sponsorPaymentAddress) ||
    !claimHex(registryPayee) ||
    !positiveAmount(night) ||
    !positiveAmount(maximumDust) ||
    typeof expiresAt !== 'number' ||
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= 0 ||
    expiresAt > 8_640_000_000_000_000
  )
    throw new Error('Invalid claim quote.');
  return Object.freeze({
    ...destination,
    id,
    sponsorAddress,
    sponsorPaymentAddress,
    registryPayee,
    night,
    maximumDust,
    expiresAt,
  });
}

export function matchesDestination(a: ClaimQuote | ClaimReceipt, b: ClaimDestination): boolean {
  return (
    a.networkId === b.networkId &&
    a.registryAddress === b.registryAddress &&
    a.accountAddress === b.accountAddress &&
    a.name === b.name
  );
}

export function claimQuoteDigest(quote: ClaimQuote): Promise<string> {
  return claimDigest(new TextEncoder().encode(JSON.stringify(claimQuote(quote))));
}

/** Imported legacy receipts remain useful for reconciliation, never for dispatch. */
export async function reviewedDispatchQuote(
  receipt: ClaimReceipt,
  saved: { quote: ClaimQuote; ownerCommitment: string | undefined } | undefined,
): Promise<ClaimQuote | undefined> {
  if (!saved || !receipt.quoteSha256 || !saved.ownerCommitment) return undefined;
  const quote = claimQuote(saved.quote);
  if (
    !matchesDestination(receipt, quote) ||
    receipt.ownerCommitment !== saved.ownerCommitment ||
    receipt.quoteSha256 !== (await claimQuoteDigest(quote))
  )
    return undefined;
  return quote;
}
