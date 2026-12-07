import { Transaction, addressFromKey } from '@midnightntwrk/ledger-v9';
import type { WalletFacade } from '@midnightntwrk/wallet-sdk-facade';
import {
  checkedNightBridgeOutput,
  hasExactNightBridgeCoin,
  type NightBridgeOutput,
  type NightBridgeTransaction,
} from '../midnames/night-bridge-output.js';
import { assertExactNightDeposit } from '../midnames/night-deposit-check.js';
import type { NightSendLeg } from '../midnames/night-send.js';
import type { BrowserNightSendScope } from '../midnames/night-send-journal.js';
import { validNightCredentialHex } from '../midnames/night-send-credential.js';
import { localNightBinding } from '../midnames/local-binding.js';
import type { NightOriginalSealContext, SealedNightOriginal } from './night-original-seal.js';

const HEX = /^[a-f0-9]{64}$/;
const ID = /^[a-f0-9]{66}$/;
const MAX_PROVEN_BYTES = 4 * 1024 * 1024;

export interface DeviceNightDepositRequest {
  readonly scope: BrowserNightSendScope;
  readonly target: string;
  readonly output: NightBridgeOutput;
  /** Proven, pre-binding ACC `deposit_unshielded` call; never a signer or seed. */
  readonly proven: Uint8Array;
  /** Exact durable failed-deposit approval, required only for a replacement. */
  readonly repairReviewId?: string;
  /** Terminal absence has a separate, evidence-bound approval from finalized FAILURE. */
  readonly repairKind?: 'terminal';
}

function checkedRepair(row: Record<string, unknown>) {
  if (
    (row.repairReviewId !== undefined &&
      (typeof row.repairReviewId !== 'string' ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(row.repairReviewId))) ||
    (row.repairKind !== undefined &&
      (row.repairKind !== 'terminal' || row.repairReviewId === undefined))
  )
    throw new Error('Invalid NIGHT deposit repair request.');
  return {
    ...(typeof row.repairReviewId === 'string' && { repairReviewId: row.repairReviewId }),
    ...(row.repairKind === 'terminal' && { repairKind: 'terminal' as const }),
  };
}

/** The worker does not trust a page-to-worker TypeScript cast or a mutated buffer. */
export function checkedDeviceNightDepositRequest(value: unknown): DeviceNightDepositRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid NIGHT deposit request.');
  const row = value as Record<string, unknown>;
  const scope = row.scope as Record<string, unknown> | undefined;
  const candidate =
    scope?.bindingId === 'acc-s3r1.1-zkir036' &&
    typeof scope.manifestSha256 === 'string' &&
    localNightBinding(scope.bindingId, scope.manifestSha256, true);
  if (
    !scope ||
    scope.networkId !== 'undeployed' ||
    typeof scope.source !== 'string' ||
    !HEX.test(scope.source) ||
    !validNightCredentialHex(scope.credentialId) ||
    typeof row.target !== 'string' ||
    !HEX.test(row.target) ||
    !(row.proven instanceof Uint8Array) ||
    row.proven.length === 0 ||
    row.proven.length > MAX_PROVEN_BYTES ||
    ((scope.bindingId !== undefined || scope.manifestSha256 !== undefined) && !candidate)
  )
    throw new Error('Invalid NIGHT deposit request.');
  return {
    scope: {
      networkId: 'undeployed',
      source: scope.source,
      credentialId: scope.credentialId,
      ...(candidate && {
        bindingId: scope.bindingId as 'acc-s3r1.1-zkir036',
        manifestSha256: scope.manifestSha256 as string,
      }),
    },
    target: row.target,
    output: checkedNightBridgeOutput(row.output),
    proven: Uint8Array.from(row.proven),
    ...checkedRepair(row),
  };
}

export function checkedDeviceNightLeg(value: unknown): NightSendLeg {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid device-held NIGHT transaction identity.');
  const row = value as Record<string, unknown>;
  const { hash, identifiers } = row;
  if (
    typeof hash !== 'string' ||
    !HEX.test(hash) ||
    !Array.isArray(identifiers) ||
    identifiers.length === 0 ||
    identifiers.length > 32 ||
    identifiers.some((id) => typeof id !== 'string' || !ID.test(id)) ||
    new Set(identifiers).size !== identifiers.length
  )
    throw new Error('The device-held deposit has no usable original transaction ID.');
  return { hash, identifiers: [...identifiers] as string[] };
}

type DepositFacade = Pick<
  WalletFacade,
  | 'adoptTransaction'
  | 'balanceUnboundTransaction'
  | 'signRecipe'
  | 'finalizeRecipe'
  | 'submitTransaction'
  | 'revert'
>;

type PreparedDeposit = {
  readonly finalized: Awaited<ReturnType<DepositFacade['finalizeRecipe']>>;
  readonly original: NightSendLeg;
  readonly request: DeviceNightDepositRequest;
  readonly sealedOriginal?: SealedNightOriginal;
  attempted: boolean;
};

type SupersededDeposit = (
  scope: BrowserNightSendScope,
  original: NightSendLeg,
  output: NightBridgeOutput,
  target: string,
  reviewId: string,
) => Promise<boolean>;

type VerifyDepositOutput = (
  scope: BrowserNightSendScope,
  target: string,
  output: NightBridgeOutput,
  prior?: NightSendLeg,
  repairReviewId?: string,
  repairKind?: 'terminal',
) => Promise<NightBridgeOutput>;

async function sealedPreparedLeg(
  seal:
    | ((raw: Uint8Array, context: NightOriginalSealContext) => Promise<SealedNightOriginal>)
    | undefined,
  raw: Uint8Array,
  request: DeviceNightDepositRequest,
  original: NightSendLeg,
) {
  const sealedOriginal = await seal?.(raw, {
    scope: request.scope,
    target: request.target,
    original,
  });
  return {
    hash: original.hash,
    identifiers: [...original.identifiers],
    ...(sealedOriginal && { sealedOriginal }),
  };
}

function exactPrepared(pending: PreparedDeposit | undefined, leg: NightSendLeg): boolean {
  return (
    !!pending &&
    leg.hash === pending.original.hash &&
    JSON.stringify(leg.identifiers) === JSON.stringify(pending.original.identifiers)
  );
}

function requestForBridge(
  request: DeviceNightDepositRequest,
  bridge: string,
  networkId: string,
  enabled: boolean,
): boolean {
  return (
    networkId === 'undeployed' && enabled && HEX.test(bridge) && request.output.owner === bridge
  );
}

async function releaseUnfencedNightDeposit(
  original: NightSendLeg,
  reviewId: string,
  pending: PreparedDeposit | undefined,
  busy: boolean,
  superseded: SupersededDeposit,
  facade: DepositFacade,
  setReleasing: (value: boolean) => void,
  clear: () => void,
): Promise<boolean> {
  const checked = checkedDeviceNightLeg(original);
  if (
    busy ||
    !pending ||
    pending.attempted ||
    pending.request.repairReviewId !== reviewId ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(reviewId) ||
    checked.hash !== pending.original.hash ||
    JSON.stringify(checked.identifiers) !== JSON.stringify(pending.original.identifiers)
  )
    throw new Error('Only the exact unattempted NIGHT repair original can be released.');
  setReleasing(true);
  try {
    if (
      !(await superseded(
        pending.request.scope,
        pending.original,
        pending.request.output,
        pending.request.target,
        reviewId,
      ))
    )
      return false;
    await facade.revert(pending.finalized);
    clear();
    return true;
  } finally {
    setReleasing(false);
  }
}

/** One in-memory prepared original per wallet session; a lost dispatch answer cannot be replayed. */
export function deviceNightDeposit(
  facade: DepositFacade,
  sign: Parameters<DepositFacade['signRecipe']>[1],
  available: () => Promise<Parameters<typeof hasExactNightBridgeCoin>[0]>,
  bridge: string,
  networkId: string,
  enabled: boolean,
  verifyOutput: VerifyDepositOutput,
  fenced: (
    scope: BrowserNightSendScope,
    original: NightSendLeg,
    output: NightBridgeOutput,
    target: string,
    sealedOriginal?: SealedNightOriginal,
  ) => Promise<boolean>,
  decode: (raw: Uint8Array) => NightBridgeTransaction = (raw) =>
    Transaction.deserialize('signature', 'proof', 'binding', raw) as NightBridgeTransaction,
  address: (owner: unknown) => string = (owner) =>
    addressFromKey(owner as Parameters<typeof addressFromKey>[0]),
  encodedBridge?: string,
  superseded: SupersededDeposit = async () => false,
  sealOriginal?: (
    raw: Uint8Array,
    context: NightOriginalSealContext,
  ) => Promise<SealedNightOriginal>,
) {
  let preparing = false;
  let releasing = false;
  let prepared: PreparedDeposit | undefined;
  return {
    async prepare(value: DeviceNightDepositRequest): Promise<NightSendLeg> {
      if (preparing || releasing || (prepared && !prepared.attempted))
        throw new Error('Reconcile the previous NIGHT deposit original.');
      preparing = true;
      let reservation: Parameters<DepositFacade['revert']>[0] | undefined;
      try {
        const request = checkedDeviceNightDepositRequest(value);
        if (!requestForBridge(request, bridge, networkId, enabled))
          throw new Error('The original controlled NIGHT output is unavailable to this wallet.');
        const verified = checkedNightBridgeOutput(
          await verifyOutput(
            request.scope,
            request.target,
            request.output,
            prepared?.original,
            request.repairReviewId,
            request.repairKind,
          ),
        );
        // The worker can release an attempted in-memory original only after
        // its own journal and canonical failed-leg check accepted the repair.
        if (request.repairKind === 'terminal' && prepared?.attempted)
          await facade.revert(prepared.finalized);
        prepared = undefined;
        if (
          verified.owner !== bridge ||
          !(await hasExactNightBridgeCoin(await available(), verified, encodedBridge))
        )
          throw new Error('The original controlled NIGHT output is unavailable to this wallet.');
        const adopted = facade.adoptTransaction(request.proven, 'Unbound');
        const recipe = await facade.balanceUnboundTransaction(adopted, {
          ttl: new Date(Date.now() + 15 * 60_000),
          tokenKindsToBalance: ['unshielded', 'dust'],
        });
        reservation = recipe;
        const signed = await facade.signRecipe(recipe, sign);
        reservation = signed;
        const finalized = await facade.finalizeRecipe(signed);
        reservation = finalized;
        // The facade's local validation snapshot omits the already deployed ACC.
        // Check the exact call, value and bridge output below; node admission
        // validates the finalized transaction against the live contract state.
        const raw = finalized.serialize();
        const transaction = decode(raw);
        assertExactNightDeposit(transaction, verified, request.target, address);
        const original = checkedDeviceNightLeg({
          hash: transaction.transactionHash(),
          identifiers: transaction.identifiers(),
        });
        const reply = await sealedPreparedLeg(sealOriginal, raw, request, original);
        prepared = {
          finalized,
          original,
          request: { ...request, output: verified },
          ...(reply.sealedOriginal && { sealedOriginal: reply.sealedOriginal }),
          attempted: false,
        };
        return reply;
      } catch (error) {
        if (reservation) await facade.revert(reservation).catch(() => undefined);
        throw error;
      } finally {
        preparing = false;
      }
    },
    async submit(original: NightSendLeg): Promise<string> {
      const checked = checkedDeviceNightLeg(original);
      const pending = prepared;
      if (releasing || !pending || pending.attempted || !exactPrepared(pending, checked))
        throw new Error('Only the fenced original NIGHT deposit can be dispatched once.');
      // Reserve before the asynchronous IndexedDB read: concurrent worker RPCs must not both dispatch.
      pending.attempted = true;
      let durable: boolean;
      try {
        durable = await fenced(
          pending.request.scope,
          pending.original,
          pending.request.output,
          pending.request.target,
          pending.sealedOriginal,
        );
      } catch (error) {
        pending.attempted = false;
        throw error;
      }
      if (!durable) {
        pending.attempted = false;
        throw new Error('The original NIGHT deposit has no matching durable journal fence.');
      }
      const result = await facade.submitTransaction(pending.finalized);
      if (result !== pending.original.identifiers.at(-1))
        throw new Error('The device wallet returned a different NIGHT submission ID.');
      return result;
    },
    async releaseUnfenced(original: NightSendLeg, reviewId: string): Promise<boolean> {
      return releaseUnfencedNightDeposit(
        original,
        reviewId,
        prepared,
        preparing || releasing,
        superseded,
        facade,
        (value) => {
          releasing = value;
        },
        () => {
          prepared = undefined;
        },
      );
    },
  };
}
