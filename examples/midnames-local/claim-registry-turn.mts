import { closeSync, existsSync, fsyncSync, openSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import {
  claimHex,
  claimReceipt,
  claimReceiptLimit,
  type ClaimReceipt,
} from '../../apps/passport-dapp/src/midnames/claim-receipt.ts';
import {
  claimQuote,
  claimQuoteDigest,
  matchesDestination,
  type ClaimQuote,
} from '../../apps/passport-dapp/src/midnames/claim-quote.ts';
import { openClaimDispatch, readClaimRecord } from './claim-dispatch.mts';
import {
  claimCompletedArchivePath,
  claimFailedArchivePath,
  claimRetiredArchivePath,
} from './claim-preparation.mts';
import { createOnce } from './create-once.mts';
import type { ClaimLane } from './claim-lane-routing.mts';

const turnLimit = 2048;
const markerLimit = claimReceiptLimit + 1024;

interface RegistryTurn {
  readonly version: 1;
  readonly registryAddress: string;
  readonly accountAddress: string;
  readonly quoteId: string;
  readonly quoteSha256: string;
  readonly quoteExpiresAt: number;
  readonly laneId: string;
}

export class ClaimRegistryTurnBusy extends Error {}

function checkedTurn(
  value: unknown,
  registryAddress: string,
  lanes: readonly ClaimLane[],
): RegistryTurn {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid registry turn.');
  const row = value as Record<string, unknown>;
  if (
    row.version !== 1 ||
    row.registryAddress !== registryAddress ||
    !claimHex(row.accountAddress) ||
    !claimHex(row.quoteId) ||
    !claimHex(row.quoteSha256) ||
    typeof row.quoteExpiresAt !== 'number' ||
    !Number.isSafeInteger(row.quoteExpiresAt) ||
    !lanes.some((lane) => lane.id === row.laneId && !!lane.journalDirectory) ||
    Object.keys(row).sort().join(',') !==
      'accountAddress,laneId,quoteExpiresAt,quoteId,quoteSha256,registryAddress,version'
  )
    throw new Error('Invalid registry turn.');
  return row as unknown as RegistryTurn;
}

function exactOriginal(turn: RegistryTurn, receipt: ClaimReceipt): boolean {
  return (
    receipt.registryAddress === turn.registryAddress &&
    receipt.accountAddress === turn.accountAddress &&
    receipt.quoteSha256 === turn.quoteSha256
  );
}

function archivedFinality(turn: RegistryTurn, lane: ClaimLane, receipt: ClaimReceipt): boolean {
  if (!lane.journalDirectory || !exactOriginal(turn, receipt)) return false;
  for (const [archive, markerName, kind] of [
    [
      claimCompletedArchivePath(lane.journalDirectory, receipt),
      'claim-indexed-success.json',
      'success',
    ],
    [
      claimFailedArchivePath(lane.journalDirectory, receipt),
      'claim-indexed-failure.json',
      'failure',
    ],
  ] as const) {
    if (!existsSync(archive)) continue;
    const journal = openClaimDispatch(archive);
    const marker = readClaimRecord(join(archive, markerName), markerLimit);
    if (
      JSON.stringify(journal.preparedReceipt()) !== JSON.stringify(receipt) ||
      !journal.hasFence(receipt) ||
      !marker ||
      typeof marker !== 'object' ||
      !('receipt' in marker) ||
      JSON.stringify(claimReceipt(marker.receipt)) !== JSON.stringify(receipt) ||
      !('finalizedHash' in marker) ||
      !claimHex(marker.finalizedHash) ||
      (kind === 'failure' &&
        (!('reason' in marker) || (marker.reason !== 'failed' && marker.reason !== 'claim-failed')))
    )
      throw new Error('Archived registry turn lacks exact indexed finality.');
    return true;
  }
  return false;
}

function archivedUnsentRetirement(
  turn: RegistryTurn,
  lane: ClaimLane,
  receipt: ClaimReceipt,
): boolean {
  if (!lane.journalDirectory || !exactOriginal(turn, receipt)) return false;
  const archive = claimRetiredArchivePath(lane.journalDirectory, receipt);
  if (!existsSync(archive)) return false;
  const journal = openClaimDispatch(archive);
  const quote = claimQuote(readClaimRecord(join(archive, `quote-${turn.quoteId}.json`), turnLimit));
  if (
    quote.id !== turn.quoteId ||
    quote.expiresAt !== turn.quoteExpiresAt ||
    !matchesDestination(receipt, quote) ||
    JSON.stringify(journal.preparedReceipt()) !== JSON.stringify(receipt) ||
    journal.hasAnyFence()
  )
    throw new Error('Retired registry turn lacks an exact unfenced sponsor archive.');
  return true;
}

/** Local registry mutation admission. A turn persists until expiry without a send or exact finality. */
export function createClaimRegistryTurn(
  directory: string,
  registryAddress: string,
  lanes: readonly ClaimLane[],
) {
  if (!claimHex(registryAddress) || !lanes.length)
    throw new Error('Invalid registry turn configuration.');
  const activePath = join(directory, 'claim-registry-turn.json');
  let dispatching = 0;
  const originalPath = (turn: RegistryTurn) =>
    join(directory, `claim-registry-turn-original-${turn.quoteId}.json`);

  const read = () => {
    const row = readClaimRecord(activePath, turnLimit);
    return row === undefined ? undefined : checkedTurn(row, registryAddress, lanes);
  };

  const retire = (turn: RegistryTurn) => {
    const archived = join(directory, `claim-registry-turn-settled-${turn.quoteId}.json`);
    if (existsSync(archived)) throw new Error('Registry turn already archived.');
    renameSync(activePath, archived);
    const parent = openSync(directory, 'r');
    try {
      fsyncSync(parent);
    } finally {
      closeSync(parent);
    }
  };

  const settle = () => {
    const turn = read();
    if (!turn || dispatching) return false;
    const lane = lanes.find((candidate) => candidate.id === turn.laneId);
    if (!lane?.journalDirectory) throw new Error('Registry turn lane is unavailable.');
    const journal = openClaimDispatch(lane.journalDirectory);
    const saved = readClaimRecord(originalPath(turn), claimReceiptLimit);
    const attempted = saved === undefined ? undefined : claimReceipt(saved);
    if (attempted && archivedUnsentRetirement(turn, lane, attempted)) {
      if (journal.hasAnyFence()) throw new Error('Retired registry turn still has a live fence.');
      retire(turn);
      return true;
    }
    const receipt = journal.preparedReceipt() ?? attempted;
    if (receipt && !exactOriginal(turn, receipt))
      throw new Error('Registry turn and sponsor original differ.');
    if (
      attempted &&
      journal.preparedReceipt() &&
      JSON.stringify(attempted) !== JSON.stringify(journal.preparedReceipt())
    )
      throw new Error('Registry turn dispatch and sponsor original differ.');
    if (receipt && archivedFinality(turn, lane, receipt)) {
      retire(turn);
      return true;
    }
    if (attempted || (receipt && journal.hasFence(receipt))) return false;
    // The sponsor checks quote expiry again before any fee-bearing dispatch.
    // After expiry an unfenced original cannot be sent, even if proof work finished late.
    if (turn.quoteExpiresAt <= Date.now() && (!receipt || !journal.hasFence(receipt))) {
      retire(turn);
      return true;
    }
    return false;
  };

  return {
    settle,
    async admit(input: unknown, lane: ClaimLane) {
      const quote = claimQuote(input);
      if (
        quote.registryAddress !== registryAddress ||
        !lane.journalDirectory ||
        !lanes.some((candidate) => candidate.id === lane.id)
      )
        throw new Error('Registry turn differs from the lane.');
      const stored = claimQuote(
        readClaimRecord(join(lane.journalDirectory, `quote-${quote.id}.json`), turnLimit),
      );
      if (JSON.stringify(stored) !== JSON.stringify(quote) || quote.expiresAt <= Date.now())
        throw new Error('Registry turn quote is unavailable or expired.');
      const digest = await claimQuoteDigest(quote);
      settle();
      const current = read();
      if (current) {
        if (
          current.accountAddress === quote.accountAddress &&
          current.quoteId === quote.id &&
          current.laneId === lane.id &&
          current.quoteSha256 === digest
        )
          return;
        throw new ClaimRegistryTurnBusy('Another registry mutation holds the turn.');
      }
      const turn: RegistryTurn = {
        version: 1,
        registryAddress,
        accountAddress: quote.accountAddress,
        quoteId: quote.id,
        quoteSha256: digest,
        quoteExpiresAt: quote.expiresAt,
        laneId: lane.id,
      };
      try {
        createOnce(activePath, JSON.stringify(turn));
      } catch (error) {
        if (!(error instanceof Error) || !('code' in error) || error.code !== 'EEXIST') throw error;
        const winner = read();
        if (
          winner?.laneId === lane.id &&
          winner.quoteId === quote.id &&
          winner.quoteSha256 === digest
        )
          return;
        throw new ClaimRegistryTurnBusy('Another registry mutation holds the turn.');
      }
    },
    assertOwner(lane: ClaimLane) {
      if (read()?.laneId !== lane.id) throw new Error('This owner has no registry turn.');
    },
    async assertPrepare(input: unknown, lane: ClaimLane) {
      const quote = claimQuote(input);
      const turn = read();
      if (
        !turn ||
        turn.laneId !== lane.id ||
        turn.accountAddress !== quote.accountAddress ||
        turn.quoteId !== quote.id ||
        turn.quoteExpiresAt <= Date.now() ||
        turn.quoteSha256 !== (await claimQuoteDigest(quote))
      )
        throw new Error('Claim preparation has no current registry turn.');
    },
    beginDispatch(input: unknown, lane: ClaimLane) {
      const receipt = claimReceipt(input);
      const turn = read();
      if (
        !turn ||
        turn.laneId !== lane.id ||
        !exactOriginal(turn, receipt) ||
        turn.quoteExpiresAt <= Date.now()
      )
        throw new Error('Claim dispatch has no current registry turn.');
      const prepared =
        lane.journalDirectory && openClaimDispatch(lane.journalDirectory).preparedReceipt();
      if (JSON.stringify(prepared) !== JSON.stringify(receipt))
        throw new Error('Registry turn dispatch differs from its sponsor original.');
      const path = originalPath(turn);
      const prior = readClaimRecord(path, claimReceiptLimit);
      if (prior === undefined) createOnce(path, JSON.stringify(receipt));
      else if (JSON.stringify(claimReceipt(prior)) !== JSON.stringify(receipt))
        throw new Error('Registry turn dispatch original changed.');
      dispatching++;
      let active = true;
      return () => {
        if (!active) return;
        active = false;
        dispatching--;
      };
    },
  };
}
