import type { PassportNameService } from '@input-output-hk/mn-passport-account/names';
import type { NetworkConfig, Prover } from '@input-output-hk/mn-passport-account/ports';
import type { PassportAccount } from '@input-output-hk/mn-passport-protocol';
import { pinnedVerifierRoster } from '@input-output-hk/mn-passport-contract';
import {
  assertNightDepositPreflight,
  proveUnboundNightDeposit,
  type MidnightBinding,
} from '@input-output-hk/mn-passport-adapter-midnight-js';
import { exactNightBridgeOutput } from './night-bridge-output.js';
import { localNightBinding } from './local-binding.js';
import { validNightCredentialBytes } from './night-send-credential.js';
import { readFinalizedNightFailure, readFinalizedNightLeg } from './night-finality.js';
import { captureNightDepositAnchor } from './night-send-anchor.js';
import { repairFailedNightDeposit } from './night-send-deposit-repair.js';
import { connectedTerminalInspection, terminalRepairAction } from './night-send-host-terminal.js';
import { selectedOwnerGuard } from './night-send-host-selection.js';
import type { GuaranteedNightDepositScan } from './night-terminal-scan.js';
import {
  sendNightByName,
  type NightSendIntent,
  type NightSendLeg,
  type NightSendRequest,
  type NightUnresolvedObservation,
} from './night-send.js';
import { createNightOwnerWithdrawal } from './night-send-owner.js';
import {
  openBrowserNightSendJournal,
  type BrowserNightSendScope,
  type BrowserNightSendRecord,
} from './night-send-journal.js';
import type { DevWallet } from '../wallet/contracts.js';

export interface ConnectedNightSendOptions {
  readonly account: PassportAccount;
  readonly scope: BrowserNightSendScope;
  readonly wallet: DevWallet;
  readonly names: PassportNameService;
  readonly isSupportedRecipient: (address: string, networkId: string) => Promise<boolean | string>;
  readonly readSourceBalance: (address: string) => Promise<bigint | undefined>;
  readonly review: (intent: NightSendIntent, balance: bigint) => Promise<boolean>;
  /** Fresh approval to finish only the saved deposit at its original ACC after the name moves. */
  readonly reviewOriginalDeposit?: (
    original: NightSendIntent,
    current: NightSendIntent,
    withdrawal: NightSendLeg,
  ) => Promise<boolean>;
  readonly reviewUnresolvedOriginalDeposit?: (
    original: NightSendIntent,
    observation: NightUnresolvedObservation,
    withdrawal: NightSendLeg,
  ) => Promise<boolean>;
  readonly reviewFailedDeposit?: (
    original: NightSendIntent,
    withdrawal: NightSendLeg,
    failedDeposit: NightSendLeg,
    current: NightSendIntent | NightUnresolvedObservation,
  ) => Promise<boolean>;
  readonly reviewTerminalDeposit?: (
    original: NightSendIntent,
    withdrawal: NightSendLeg,
    terminalDeposit: NightSendLeg,
    current: NightSendIntent | NightUnresolvedObservation,
    scan: GuaranteedNightDepositScan,
  ) => Promise<boolean>;
  /** Check that the selected account, credential and wallet still match this host. */
  readonly checkScope: () => void;
  /** Check the exact named route after the actual owner credential ceremony. */
  readonly checkApproved: (intent: NightSendIntent) => void;
  /** Progress presentation only; never authorizes or retries a payment leg. */
  readonly onDeposit?: () => void;
  readonly network: NetworkConfig;
  readonly binding: MidnightBinding;
  readonly prover: Prover;
  /** Independently pinned local proof route for an old recipient of a candidate source. */
  readonly oldRecipient?: {
    readonly network: NetworkConfig;
    readonly binding: MidnightBinding;
    readonly prover: Prover;
  };
  /** Opt in only after the exact local candidate build and registry profile are checked. */
  readonly provisionalLocal?: boolean;
}

export interface ConnectedNightSendDeps {
  readonly journal: typeof openBrowserNightSendJournal;
  readonly finalized: typeof readFinalizedNightLeg;
  readonly failed?: typeof readFinalizedNightFailure;
  readonly prove: typeof proveUnboundNightDeposit;
  readonly captureAnchor?: typeof captureNightDepositAnchor;
}

const live: ConnectedNightSendDeps = {
  journal: openBrowserNightSendJournal,
  finalized: readFinalizedNightLeg,
  failed: readFinalizedNightFailure,
  prove: proveUnboundNightDeposit,
  captureAnchor: captureNightDepositAnchor,
};
const ADDRESS = /^[a-f0-9]{64}$/;
const FENCE_PREFLIGHT_ERROR =
  'The selected chain cannot fence a finalized withdrawal before submission.';
const FEE_STAGES = new Set([
  'request',
  'wallet-ready',
  'balance',
  'sign',
  'finalize',
  'output-check',
]);
const FEE_CLEANUP = new Set(['not-needed', 'reverted', 'unknown']);
const ownData = (value: object, key: string): unknown => {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  return descriptor && 'value' in descriptor ? descriptor.value : undefined;
};

/** Read only fixed wallet diagnostics through the account core's error cause. */
function safeFeeFailureDetail(error: unknown): string {
  let current = error;
  try {
    for (let depth = 0; depth < 4; depth++) {
      if (!current || typeof current !== 'object') break;
      const name = ownData(current, 'name');
      const stage = ownData(current, 'stage');
      const cleanup = ownData(current, 'cleanup');
      if (
        name === 'NightWithdrawalFeeWorkerError' &&
        typeof stage === 'string' &&
        FEE_STAGES.has(stage) &&
        typeof cleanup === 'string' &&
        FEE_CLEANUP.has(cleanup)
      )
        return cleanup === 'unknown'
          ? ` Fee preparation stopped at ${stage}; wallet reservation cleanup is unconfirmed.`
          : ` Fee preparation stopped at ${stage}; reservation cleanup: ${cleanup}.`;
      current = ownData(current, 'cause');
    }
  } catch {
    // Error causes are untrusted host values. Diagnostics must never replace a
    // proven pre-submit refusal after its exact journal record was archived.
  }
  return '';
}

export class NightOwnerPreSubmitRefused extends Error {
  constructor(cause: unknown) {
    super(
      'The owner call stopped before the durable submission fence. The pinned adapter dispatched no NIGHT withdrawal.' +
        safeFeeFailureDetail(cause) +
        ' Check the wallet fee state before another payment.',
      { cause },
    );
    this.name = 'NightOwnerPreSubmitRefused';
  }
}
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

function matchingCandidateJournalScope(
  scope: BrowserNightSendScope,
  network: NetworkConfig,
): boolean {
  if (network.bindingId === 'acc-s3r1.1-zkir036')
    return scope.bindingId === network.bindingId && scope.manifestSha256 === network.manifestSha256;
  return scope.bindingId === undefined && scope.manifestSha256 === undefined;
}

function checkedOldRecipient(options: ConnectedNightSendOptions, source: NetworkConfig): void {
  const old = options.oldRecipient;
  if (!old) return;
  const recipient = old.network;
  if (
    source.bindingId !== 'acc-s3r1.1-zkir036' ||
    recipient.bindingId !== 'acc-s3r1.1' ||
    !localNightBinding(recipient.bindingId, recipient.manifestSha256) ||
    recipient.networkId !== source.networkId ||
    recipient.indexerUrl !== source.indexerUrl ||
    recipient.indexerWsUrl !== source.indexerWsUrl ||
    recipient.nodeUrl !== source.nodeUrl ||
    !/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):[0-9]+\/v1\/zk\/acc-s3r1\.1$/.test(
      recipient.artefactUrl,
    )
  )
    throw new Error('The old recipient proof route differs from the local candidate chain.');
  assertNightDepositPreflight({
    ...old,
    target: '0'.repeat(64),
    amount: 1n,
    walletKeys: { coinPublicKey: 'preflight', encryptionPublicKey: 'preflight' },
    recipientVerifierRoster: pinnedVerifierRoster(recipient.bindingId),
  });
}

function checkedSelection(options: ConnectedNightSendOptions) {
  const { account, wallet } = options;
  const scope = Object.freeze({ ...options.scope });
  const network = Object.freeze({ ...options.network });
  if (
    network.networkId !== 'undeployed' ||
    !localNightBinding(network.bindingId, network.manifestSha256, options.provisionalLocal) ||
    scope.networkId !== network.networkId ||
    scope.source !== account.address ||
    !matchingCandidateJournalScope(scope, network) ||
    !validNightCredentialBytes(account.credentialId) ||
    hex(account.credentialId) !== scope.credentialId ||
    account.networkId !== network.networkId ||
    account.bindingId !== network.bindingId ||
    account.scheme !== 'jubjub-schnorr' ||
    !ADDRESS.test(network.manifestSha256) ||
    !network.indexerUrl ||
    !network.indexerWsUrl ||
    !network.nodeUrl ||
    !network.artefactUrl ||
    typeof options.binding.Contract !== 'function' ||
    typeof options.binding.ledger !== 'function' ||
    typeof options.prover.proveTx !== 'function' ||
    options.names.provider.mode !== 'external' ||
    !/^midnames:[a-f0-9]{64}$/.test(options.names.provider.id) ||
    options.names.provider.namespace !== 'night'
  )
    throw new Error('The selected ACC, name service, or device wallet cannot send NIGHT by name.');
  const recipientVerifierRoster = pinnedVerifierRoster(network.bindingId);
  checkedOldRecipient(options, network);
  if (network.bindingId === 'acc-s3r1.1-zkir036')
    // Structural preflight only. The resolved recipient and real wallet keys are
    // checked again by the adapter after withdrawal finality, before proving.
    assertNightDepositPreflight({
      network,
      binding: options.binding,
      target: '0'.repeat(64),
      amount: 1n,
      walletKeys: { coinPublicKey: 'preflight', encryptionPublicKey: 'preflight' },
      prover: options.prover,
      recipientVerifierRoster,
      provisionalLocal: !!options.provisionalLocal,
    });
  const bridge = wallet.nightBridge;
  if (!bridge)
    throw new Error('The selected ACC, name service, or device wallet cannot send NIGHT by name.');
  return { scope, network, bridge };
}

function checkedRecoveryReview(options: ConnectedNightSendOptions, checkSelected: () => void) {
  const review = options.reviewOriginalDeposit;
  if (!review) return undefined;
  return async (original: NightSendIntent, current: NightSendIntent, withdrawal: NightSendLeg) => {
    checkSelected();
    const approved = await review(original, current, withdrawal);
    checkSelected();
    return approved;
  };
}

function checkedUnresolvedReview(options: ConnectedNightSendOptions, checkSelected: () => void) {
  const review = options.reviewUnresolvedOriginalDeposit;
  if (!review) return undefined;
  return async (
    original: NightSendIntent,
    observation: NightUnresolvedObservation,
    withdrawal: NightSendLeg,
  ) => {
    checkSelected();
    const approved = await review(original, observation, withdrawal);
    checkSelected();
    return approved;
  };
}

function checkedRecoveryCallbacks(options: ConnectedNightSendOptions, checkSelected: () => void) {
  const reviewOriginalDeposit = checkedRecoveryReview(options, checkSelected);
  const reviewUnresolvedOriginalDeposit = checkedUnresolvedReview(options, checkSelected);
  return {
    ...(reviewOriginalDeposit && { reviewOriginalDeposit }),
    ...(reviewUnresolvedOriginalDeposit && { reviewUnresolvedOriginalDeposit }),
  };
}

async function supportedRecipient(
  options: ConnectedNightSendOptions,
  network: NetworkConfig,
  address: string,
  networkId: string,
) {
  const observed = await options.isSupportedRecipient(address, networkId);
  const detected = observed === true ? network.bindingId : observed;
  return detected === network.bindingId || (detected === 'acc-s3r1.1' && options.oldRecipient)
    ? detected
    : false;
}

function depositPort(
  options: ConnectedNightSendOptions,
  scope: BrowserNightSendScope,
  network: NetworkConfig,
  bridge: NonNullable<DevWallet['nightBridge']>,
  finalized: (original: NightSendLeg) => ReturnType<typeof readFinalizedNightLeg>,
  checkSelected: () => void,
  deps: ConnectedNightSendDeps,
) {
  return async (
    intent: NightSendIntent,
    withdrawal: NightSendLeg,
    repairReviewId?: string,
    repairKind?: 'terminal',
  ) => {
    checkSelected();
    const recipient =
      intent.recipientBindingId === 'acc-s3r1.1' && options.oldRecipient
        ? options.oldRecipient
        : intent.recipientBindingId === network.bindingId
          ? { network, binding: options.binding, prover: options.prover }
          : undefined;
    if (!recipient)
      throw new Error('The original NIGHT recipient requires a different artifact binding.');
    options.onDeposit?.();
    const observed = await finalized(withdrawal);
    if (!observed) throw new Error('The original NIGHT withdrawal is not final.');
    const output = exactNightBridgeOutput(intent, withdrawal, observed.transaction);
    // A terminally absent attempted original may still reserve this coin in the
    // wallet. Only the worker may release it, after its own exact scan/review check.
    if (repairKind !== 'terminal' && !(await bridge.hasOutput(output)))
      throw new Error('The device wallet has not observed the original NIGHT output.');
    checkSelected();
    const beforeSubmit = await deps.captureAnchor?.(network.nodeUrl);
    const keys = await options.wallet.descriptor.connect(network.networkId);
    const addresses = await keys.getShieldedAddresses();
    const proven = await deps.prove({
      network: recipient.network,
      binding: recipient.binding,
      target: intent.target,
      amount: BigInt(intent.amount),
      walletKeys: {
        coinPublicKey: addresses.shieldedCoinPublicKey,
        encryptionPublicKey: addresses.shieldedEncryptionPublicKey,
      },
      prover: recipient.prover,
      recipientVerifierRoster: pinnedVerifierRoster(recipient.network.bindingId),
      provisionalLocal:
        recipient.network.bindingId === network.bindingId && !!options.provisionalLocal,
    });
    checkSelected();
    const original = await bridge.prepareDeposit({
      scope,
      target: intent.target,
      output,
      proven,
      ...(repairReviewId && { repairReviewId }),
      ...(repairKind && { repairKind }),
    });
    if (beforeSubmit && !original.sealedOriginal)
      throw new Error('The device wallet did not retain the encrypted NIGHT original.');
    return {
      original,
      ...(beforeSubmit &&
        original.sealedOriginal && {
          evidence: { beforeSubmit, sealedOriginal: original.sealedOriginal },
        }),
      async releaseIfSuperseded() {
        if (!repairReviewId) return false;
        checkSelected();
        return bridge.releaseUnfencedDeposit(original, repairReviewId);
      },
      async dispatch() {
        checkSelected();
        await bridge.submitDeposit(original);
      },
    };
  };
}

async function repairConnectedDeposit(input: {
  options: ConnectedNightSendOptions;
  deps: ConnectedNightSendDeps;
  factory: IDBFactory;
  scope: BrowserNightSendScope;
  network: NetworkConfig;
  bridge: NonNullable<DevWallet['nightBridge']>;
  rawBridge: string;
  isSupportedRecipient: (address: string, networkId: string) => Promise<boolean | string>;
  finalized: (leg: NightSendLeg) => ReturnType<typeof readFinalizedNightLeg>;
  prepareDeposit: (
    intent: NightSendIntent,
    withdrawal: NightSendLeg,
  ) => ReturnType<ReturnType<typeof depositPort>>;
  checkSelected: () => void;
}) {
  const { options, deps, factory, scope, network, bridge, rawBridge } = input;
  input.checkSelected();
  if (!options.reviewFailedDeposit)
    throw new Error('Failed NIGHT deposit repair requires explicit review.');
  if ((await bridge.getAddress()) !== rawBridge)
    throw new Error('The saved NIGHT bridge differs from this wallet.');
  const journal = await deps.journal(factory, scope);
  try {
    const saved = await journal.readIntent();
    if (!saved || saved.bridge !== rawBridge)
      throw new Error('The saved NIGHT bridge differs from this wallet.');
    const result = await repairFailedNightDeposit({
      names: options.names,
      journal,
      isSupportedRecipient: input.isSupportedRecipient,
      finalized: async (leg) => !!(await input.finalized(leg)),
      failed: async (leg) => !!(await deps.failed?.(network.indexerUrl, network.nodeUrl, leg)),
      review: options.reviewFailedDeposit,
      prepareDeposit: input.prepareDeposit,
      checkScope: input.checkSelected,
    });
    if (result.phase === 'completed') {
      const retained = await journal.readIntent();
      if (!retained) throw new Error('The original NIGHT payment intent is missing.');
      await journal.archiveCompleted(
        retained,
        result.withdrawal,
        result.deposit,
        async (leg) => !!(await input.finalized(leg)),
      );
    }
    return result;
  } finally {
    journal.close();
  }
}

async function checkDeviceWalletNetwork(wallet: DevWallet, network: NetworkConfig) {
  const connected = await wallet.descriptor.connect(network.networkId);
  const configuration = await connected.getConfiguration();
  if (
    configuration.networkId !== network.networkId ||
    configuration.indexerUri !== network.indexerUrl ||
    configuration.indexerWsUri !== network.indexerWsUrl ||
    configuration.substrateNodeUri !== network.nodeUrl
  )
    throw new Error('The device wallet and named-send chain configuration differ.');
}

/** Compose the owner and device-held wallet without giving the resolver signing authority. */
export async function createConnectedNightSend(
  options: ConnectedNightSendOptions,
  factory: IDBFactory = indexedDB,
  deps: ConnectedNightSendDeps = live,
) {
  const { account, wallet } = options;
  const { scope, network, bridge } = checkedSelection(options);
  const checkSelected = selectedOwnerGuard(options, scope, network);
  checkSelected();
  await checkDeviceWalletNetwork(wallet, network);
  const rawBridge = await bridge.getAddress();
  if (!ADDRESS.test(rawBridge)) throw new Error('The device-held NIGHT bridge is invalid.');
  const finalized = async (original: NightSendLeg) =>
    deps.finalized(network.indexerUrl, network.nodeUrl, original);
  const ownerWithdrawal = createNightOwnerWithdrawal(
    account,
    (intent) => {
      checkSelected();
      options.checkApproved(intent);
      checkSelected();
    },
    { manifestSha256: network.manifestSha256, provisionalLocal: !!options.provisionalLocal },
  );
  const prepareDeposit = depositPort(
    options,
    scope,
    network,
    bridge,
    finalized,
    checkSelected,
    deps,
  );
  const isSupportedRecipient = (address: string, networkId: string) =>
    supportedRecipient(options, network, address, networkId);
  return {
    async send(request: NightSendRequest) {
      checkSelected();
      if (request.bridge !== rawBridge || (await bridge.getAddress()) !== rawBridge)
        throw new Error('The reviewed NIGHT bridge differs from this wallet.');
      const journal = await deps.journal(factory, scope);
      let ownerRefusedBeforeCallback = false;
      try {
        const result = await sendNightByName(request, {
          names: options.names,
          journal,
          isSupportedRecipient,
          readSourceBalance: options.readSourceBalance,
          async review(intent, balance) {
            checkSelected();
            const approved = await options.review(intent, balance);
            checkSelected();
            return approved;
          },
          ...checkedRecoveryCallbacks(options, checkSelected),
          async submitWithdrawal(intent, beforeSubmit) {
            let callbackEntered = false;
            try {
              checkSelected();
              await ownerWithdrawal(intent, async (submission) => {
                callbackEntered = true;
                checkSelected();
                await beforeSubmit(submission);
                checkSelected();
              });
            } catch (error) {
              // The selected account/adapter must await the entire callback
              // before dispatch. Once this callback starts, a failed fence is
              // retained as uncertain instead of inferred from a missing ID.
              if (!callbackEntered) ownerRefusedBeforeCallback = true;
              throw error;
            }
          },
          finalized: async (original) => !!(await finalized(original)),
          failed: async (original) =>
            !!(await deps.failed?.(network.indexerUrl, network.nodeUrl, original)),
          prepareDeposit,
        });
        if (result.phase === 'completed' && result.deposit) {
          const retained = await journal.readIntent();
          if (!retained) throw new Error('The original NIGHT payment intent is missing.');
          await journal.archiveCompleted(
            retained,
            result.withdrawal,
            result.deposit,
            async (original) => !!(await finalized(original)),
          );
        }
        return result;
      } catch (error) {
        // The account core rejects this specific unsupported chain before credential use.
        // Keep its exact request in history; all later failures retain the active fence.
        if (
          error instanceof Error &&
          'code' in error &&
          error.code === 'BindingUnsupported' &&
          error.message === FENCE_PREFLIGHT_ERROR
        ) {
          const intent = await journal.readIntent();
          if (intent?.requestId === request.requestId) await journal.retireUnsupportedFence(intent);
        } else if (ownerRefusedBeforeCallback) {
          const intent = await journal.readIntent();
          if (intent?.requestId === request.requestId) {
            await journal.retirePreSubmitRefused(intent);
            throw new NightOwnerPreSubmitRefused(error);
          }
        }
        throw error;
      } finally {
        journal.close();
      }
    },
    repairFailedDeposit: () =>
      repairConnectedDeposit({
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
      }),
    repairTerminalDeposit: terminalRepairAction({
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
    }),
    inspectSavedDeposit: connectedTerminalInspection(bridge, scope, rawBridge, checkSelected),
    async readActive(): Promise<BrowserNightSendRecord | undefined> {
      checkSelected();
      const journal = await deps.journal(factory, scope);
      try {
        return await journal.readActive();
      } finally {
        journal.close();
      }
    },
  };
}
