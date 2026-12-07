import type { GuaranteedNightDepositScan } from '../midnames/night-terminal-scan.js';

const hex = (item: unknown) => typeof item === 'string' && /^[a-f0-9]{64}$/.test(item);
const height = (item: unknown) => Number.isSafeInteger(item) && (item as number) >= 0;

function checkedBounds(row: Record<string, unknown>) {
  const before = row.beforeSubmit as Record<string, unknown> | undefined;
  const finalized = row.finalized as Record<string, unknown> | undefined;
  const expiresAt = typeof row.expiresAt === 'string' ? Date.parse(row.expiresAt) : Number.NaN;
  if (
    !before ||
    !height(before.height) ||
    !hex(before.hash) ||
    !finalized ||
    !height(finalized.height) ||
    !hex(finalized.hash) ||
    !Number.isSafeInteger(finalized.timestamp) ||
    !Number.isSafeInteger(expiresAt) ||
    (finalized.timestamp as number) <= expiresAt ||
    (finalized.height as number) < (before.height as number)
  )
    throw new Error('Invalid NIGHT terminal inspection reply.');
  return { before, finalized };
}

/** Treat worker results as untrusted and never expose an authorizing release claim. */
export function checkedNightTerminalReply(value: unknown): GuaranteedNightDepositScan {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid NIGHT terminal inspection reply.');
  const row = value as Record<string, unknown>;
  const { before, finalized } = checkedBounds(row);
  if (
    !['ABSENT_AFTER_TTL', 'INCLUDED'].includes(String(row.status)) ||
    !height(row.scannedBlocks) ||
    (row.scannedBlocks as number) === 0 ||
    (row.scannedBlocks as number) > 4096 ||
    typeof row.indexerOriginalPresent !== 'boolean' ||
    row.releaseAuthorized !== false ||
    (row.status === 'INCLUDED') !== height(row.includedHeight) ||
    (row.status === 'INCLUDED' &&
      ((row.includedHeight as number) < (before.height as number) ||
        (row.includedHeight as number) > (finalized.height as number))) ||
    (row.status === 'INCLUDED' && !row.indexerOriginalPresent) ||
    (row.status === 'ABSENT_AFTER_TTL' && row.indexerOriginalPresent)
  )
    throw new Error('Invalid NIGHT terminal inspection reply.');
  return {
    status: row.status as GuaranteedNightDepositScan['status'],
    beforeSubmit: { height: before.height as number, hash: before.hash as string },
    finalized: {
      height: finalized.height as number,
      hash: finalized.hash as string,
      timestamp: finalized.timestamp as number,
    },
    expiresAt: row.expiresAt as string,
    scannedBlocks: row.scannedBlocks as number,
    ...(row.status === 'INCLUDED' && { includedHeight: row.includedHeight as number }),
    indexerOriginalPresent: row.indexerOriginalPresent as boolean,
    releaseAuthorized: false,
  } as GuaranteedNightDepositScan;
}
