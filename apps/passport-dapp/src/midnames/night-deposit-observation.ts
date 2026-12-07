import { ContractCall, Transaction } from '@midnightntwrk/ledger-v9';
import type { NightBridgeTransaction } from './night-bridge-output.js';

const HEX = /^[a-f0-9]{64}$/;
const NIGHT = '00'.repeat(32);
type Intent =
  NonNullable<NightBridgeTransaction['intents']> extends ReadonlyMap<number, infer I> ? I : never;

function depositCallId(intents: readonly (readonly [number, Intent])[], target: string): number {
  const actions = intents.flatMap(([id, intent]) =>
    (intent.actions ?? []).map((action) => ({ id, action })),
  );
  const [entry] = actions;
  const call = entry?.action;
  const entryPoint =
    call instanceof ContractCall
      ? typeof call.entryPoint === 'string'
        ? call.entryPoint
        : new TextDecoder().decode(call.entryPoint)
      : undefined;
  if (
    !entry ||
    actions.length !== 1 ||
    !(call instanceof ContractCall) ||
    call.address !== target ||
    entryPoint !== 'deposit_unshielded'
  )
    throw new Error('The observed deposit has a different ACC action.');
  return entry.id;
}

function assertNoExtraEffects(deposit: Intent | undefined, fee: Intent | undefined): void {
  const offer = deposit?.guaranteedUnshieldedOffer;
  const input = offer?.inputs[0];
  if (
    !deposit ||
    !fee ||
    deposit.dustActions ||
    deposit.fallibleUnshieldedOffer ||
    offer?.inputs.length !== 1 ||
    offer.outputs.length !== 0 ||
    !input ||
    input.type !== NIGHT ||
    input.value <= 0n ||
    fee.actions?.length ||
    fee.guaranteedUnshieldedOffer ||
    fee.fallibleUnshieldedOffer ||
    !fee.dustActions?.spends.length ||
    fee.dustActions.registrations.length
  )
    throw new Error('The observed NIGHT deposit has additional inputs, outputs or effects.');
}

/** Read-only shape check. It cannot bind an input to a saved withdrawal output. */
export function observedNightDepositIntent(
  transaction: NightBridgeTransaction,
  target: string,
): number {
  if (
    !HEX.test(target) ||
    transaction.rewards ||
    transaction.guaranteedOffer ||
    transaction.fallibleOffer?.size
  )
    throw new Error('The observed transaction has an unsupported top-level effect.');
  const intents = [...(transaction.intents ?? [])];
  if (intents.length !== 2) throw new Error('The observed deposit must have two intents.');
  const depositId = depositCallId(intents, target);
  assertNoExtraEffects(
    intents.find(([id]) => id === depositId)?.[1],
    intents.find(([id]) => id !== depositId)?.[1],
  );
  return depositId;
}

/** Decode fixture bytes with the same pinned Ledger module used by the app's guard. */
export function observedNightDepositIntentRaw(raw: Uint8Array, target: string): number {
  return observedNightDepositIntent(
    Transaction.deserialize('signature', 'proof', 'binding', raw) as NightBridgeTransaction,
    target,
  );
}
