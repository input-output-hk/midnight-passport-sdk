import type { openBrowserNightSendJournal, BrowserNightSendScope } from './night-send-journal.js';
import {
  repairTerminalNightDeposit,
  type TerminalRepairPorts,
} from './night-send-terminal-repair.js';
import type { ConnectedNightSendDeps, ConnectedNightSendOptions } from './night-send-host.js';
import type { NetworkConfig } from '@input-output-hk/mn-passport-account/ports';
import type { DevWallet } from '../wallet/contracts.js';
import type { NightSendIntent, NightSendLeg } from './night-send.js';
import type { BrowserNightDepositEvidence } from './night-send-evidence-journal.js';

type Ports = Omit<TerminalRepairPorts, 'journal'> & {
  readonly openJournal: typeof openBrowserNightSendJournal;
  readonly factory: IDBFactory;
  readonly scope: BrowserNightSendScope;
  readonly getBridge: () => Promise<string>;
  readonly rawBridge: string;
};

export function connectedTerminalInspection(
  bridge: NonNullable<DevWallet['nightBridge']>,
  scope: BrowserNightSendScope,
  rawBridge: string,
  checkSelected: () => void,
) {
  return async (throughHeight?: number) => {
    checkSelected();
    if ((await bridge.getAddress()) !== rawBridge)
      throw new Error('The saved NIGHT bridge differs from this wallet.');
    return bridge.inspectSavedDeposit(scope, throughHeight);
  };
}

interface ActionInput {
  readonly options: ConnectedNightSendOptions;
  readonly deps: ConnectedNightSendDeps;
  readonly factory: IDBFactory;
  readonly scope: BrowserNightSendScope;
  readonly network: NetworkConfig;
  readonly bridge: NonNullable<DevWallet['nightBridge']>;
  readonly rawBridge: string;
  readonly isSupportedRecipient: TerminalRepairPorts['isSupportedRecipient'];
  readonly finalized: (leg: NightSendLeg) => Promise<unknown>;
  readonly prepareDeposit: (
    intent: NightSendIntent,
    withdrawal: NightSendLeg,
    reviewId?: string,
    kind?: 'terminal',
  ) => Promise<{
    original: NightSendLeg;
    evidence?: BrowserNightDepositEvidence;
    dispatch(): Promise<void>;
    releaseIfSuperseded(): Promise<boolean>;
  }>;
  readonly checkSelected: () => void;
}

export function terminalRepairAction(input: ActionInput) {
  const {
    options,
    deps,
    factory,
    scope,
    network,
    bridge,
    rawBridge,
    isSupportedRecipient,
    finalized,
    prepareDeposit,
    checkSelected,
  } = input;
  return async () => {
    if (!options.reviewTerminalDeposit)
      throw new Error('Terminal NIGHT deposit repair requires explicit review.');
    return repairConnectedTerminalDeposit({
      names: options.names,
      isSupportedRecipient,
      finalized: async (leg) => !!(await finalized(leg)),
      failed: async (leg) => !!(await deps.failed?.(network.indexerUrl, network.nodeUrl, leg)),
      terminal: connectedTerminalInspection(bridge, scope, rawBridge, checkSelected),
      review: options.reviewTerminalDeposit,
      prepareDeposit: (intent, withdrawal, reviewId) =>
        prepareDeposit(intent, withdrawal, reviewId, 'terminal'),
      checkScope: checkSelected,
      openJournal: deps.journal,
      factory,
      scope,
      getBridge: () => bridge.getAddress(),
      rawBridge,
    });
  };
}

/** Host verifies the selected wallet before and after the reviewed terminal transition. */
export async function repairConnectedTerminalDeposit(ports: Ports) {
  ports.checkScope();
  if ((await ports.getBridge()) !== ports.rawBridge)
    throw new Error('The saved NIGHT bridge differs from this wallet.');
  const journal = await ports.openJournal(ports.factory, ports.scope);
  try {
    const saved = await journal.readIntent();
    if (!saved || saved.bridge !== ports.rawBridge)
      throw new Error('The saved NIGHT bridge differs from this wallet.');
    const result = await repairTerminalNightDeposit({ ...ports, journal });
    if (result.phase === 'completed') {
      const retained = await journal.readIntent();
      if (!retained) throw new Error('The original NIGHT payment intent is missing.');
      await journal.archiveCompleted(retained, result.withdrawal, result.deposit, ports.finalized);
    }
    return result;
  } finally {
    journal.close();
  }
}
