import {
  openBrowserNightSendJournal,
  type BrowserNightSendScope,
} from '../midnames/night-send-journal.js';
import {
  scanGuaranteedNightDeposit,
  type GuaranteedNightDepositScan,
} from '../midnames/night-terminal-scan.js';
import { openNightOriginal } from './night-original-seal.js';
import type { DevWalletConfig } from './contracts.js';

/** Read the saved original only inside the selected wallet worker. No raw bytes cross to the page. */
export async function inspectSavedNightDeposit(
  scope: BrowserNightSendScope,
  key: CryptoKey,
  config: DevWalletConfig,
  throughHeight?: number,
  factory: IDBFactory = indexedDB,
  scan: typeof scanGuaranteedNightDeposit = scanGuaranteedNightDeposit,
): Promise<GuaranteedNightDepositScan> {
  if (config.networkId !== scope.networkId)
    throw new Error('The saved NIGHT original belongs to another wallet network.');
  if (throughHeight !== undefined && (!Number.isSafeInteger(throughHeight) || throughHeight < 0))
    throw new Error('The NIGHT terminal scan block height is invalid.');
  const journal = await openBrowserNightSendJournal(factory, scope);
  try {
    const saved = await journal.readActive();
    if (!saved?.withdrawal || !saved.deposit || !saved.depositEvidence)
      throw new Error('The saved NIGHT original has no encrypted terminal evidence.');
    const { deposit, depositEvidence, intent } = saved;
    const original = await openNightOriginal(key, depositEvidence.sealedOriginal, {
      scope,
      target: intent.target,
      original: deposit,
    });
    try {
      return await scan({
        original,
        leg: deposit,
        target: intent.target,
        beforeSubmit: depositEvidence.beforeSubmit,
        ...(throughHeight !== undefined && { throughHeight }),
        nodeUrl: config.nodeUri,
        indexerUrl: config.indexerUri,
      });
    } finally {
      original.fill(0);
    }
  } finally {
    journal.close();
  }
}
