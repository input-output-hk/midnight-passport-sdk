import { openBrowserNightSendJournal } from '../src/midnames/night-send-journal.js';
import { createMidnamesNameService } from '../src/midnames/resolver.js';
import { repairConnectedTerminalDeposit } from '../src/midnames/night-send-host-terminal.js';

/** Browser-side fixture: real IndexedDB/coordinator, modeled network and wallet ports. */
export async function runTerminalBrowserFixture() {
  const source = 'a'.repeat(64);
  const bridge = 'c'.repeat(64);
  const target = 'd'.repeat(64);
  const registry = 'e'.repeat(64);
  const scope = { networkId: 'undeployed' as const, source, credentialId: 'b'.repeat(64) };
  const intent = {
    requestId: 'a1234567-a123-4123-8123-a123456789ab',
    networkId: 'undeployed' as const,
    source,
    bridge,
    asset: 'NIGHT' as const,
    amount: '4',
    name: 'bob.night',
    target,
    providerId: `midnames:${registry}`,
    namespace: 'night' as const,
    operations: ['withdraw_unshielded_with_jubjub', 'deposit_unshielded'] as const,
  };
  const withdrawal = { hash: '1'.repeat(64), identifiers: ['00' + '2'.repeat(64)] };
  const old = { hash: '3'.repeat(64), identifiers: ['01' + '4'.repeat(64)] };
  const replacement = { hash: '5'.repeat(64), identifiers: ['01' + '6'.repeat(64)] };
  const evidence = (nonce: number) => ({
    beforeSubmit: { height: 7, hash: '9'.repeat(64) },
    sealedOriginal: {
      version: 1 as const,
      nonce: new Uint8Array(12).fill(nonce),
      ciphertext: new Uint8Array(17).fill(2),
    },
  });
  const scan = {
    status: 'ABSENT_AFTER_TTL' as const,
    beforeSubmit: evidence(1).beforeSubmit,
    finalized: { height: 8, hash: 'a'.repeat(64), timestamp: 100 },
    expiresAt: new Date(99).toISOString(),
    scannedBlocks: 2,
    indexerOriginalPresent: false,
    releaseAuthorized: false as const,
  };
  const names = createMidnamesNameService(
    { networkId: 'undeployed', namespace: 'night', registryAddress: registry },
    {
      async readTarget() {
        return { kind: 'contract' as const, address: target };
      },
      async isSupportedAccount() {
        return true;
      },
    },
  );
  const journal = await openBrowserNightSendJournal(indexedDB, scope);
  try {
    await journal.createIntent(intent);
    await journal.fenceLeg('withdraw', withdrawal);
    await journal.fenceDeposit(old, evidence(1));
  } finally {
    journal.close();
  }
  let reviews = 0;
  let preparations = 0;
  let dispatches = 0;
  let scans = 0;
  const completed = await repairConnectedTerminalDeposit({
    names,
    factory: indexedDB,
    scope,
    rawBridge: bridge,
    getBridge: async () => bridge,
    checkScope() {},
    openJournal: openBrowserNightSendJournal,
    isSupportedRecipient: async () => 'acc-s3r1.1',
    finalized: async (leg) => leg.hash === withdrawal.hash || leg.hash === replacement.hash,
    failed: async () => false,
    terminal: async (height) => {
      if (height !== undefined && height !== scan.finalized.height)
        throw new Error('The terminal block changed.');
      scans++;
      return scan;
    },
    review: async (reviewed, savedWithdrawal, savedDeposit) => {
      if (
        reviewed.requestId !== intent.requestId ||
        savedWithdrawal.hash !== withdrawal.hash ||
        savedDeposit.hash !== old.hash
      )
        throw new Error('The browser reviewed a different original.');
      reviews++;
      return true;
    },
    prepareDeposit: async (_reviewed, savedWithdrawal, reviewId, kind) => {
      if (savedWithdrawal.hash !== withdrawal.hash || !reviewId || kind !== 'terminal')
        throw new Error('The browser prepared a different payment.');
      preparations++;
      return {
        original: replacement,
        evidence: evidence(2),
        async dispatch() {
          dispatches++;
        },
        async releaseIfSuperseded() {
          return true;
        },
      };
    },
  });
  return {
    phase: completed.phase,
    withdrawal: completed.withdrawal.hash,
    old: completed.terminalOriginal.hash,
    replacement: completed.deposit.hash,
    reviews,
    preparations,
    dispatches,
    scans,
    requestId: intent.requestId,
  };
}

export async function readTerminalBrowserArchive(requestId: string) {
  const journal = await openBrowserNightSendJournal(indexedDB, {
    networkId: 'undeployed',
    source: 'a'.repeat(64),
    credentialId: 'b'.repeat(64),
  });
  try {
    const active = await journal.readActive();
    const saved = await journal.readArchived(requestId);
    return {
      active: active !== undefined,
      deposit: saved?.deposit?.hash,
      old: saved?.terminalDepositRepairs?.[0]?.originalDeposit.hash,
      sealedOld:
        saved?.terminalDepositRepairs?.[0]?.originalEvidence.sealedOriginal.ciphertext.length,
    };
  } finally {
    journal.close();
  }
}
