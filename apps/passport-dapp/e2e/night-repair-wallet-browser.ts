// Browser-side synthetic wallet for the same-origin repair race. The real
// deviceNightDeposit guard and IndexedDB journal run in each tab; no value is sent.
import { ContractCall } from '@midnightntwrk/ledger-v9';
import { deviceNightDeposit } from '../src/wallet/night-deposit.js';
import {
  exactFencedNightDeposit,
  supersededUnfencedNightDeposit,
} from '../src/wallet/night-deposit-fence.js';
import type { NightSendLeg } from '../src/midnames/night-send.js';

const bridge = '56'.repeat(32);
const target = '78'.repeat(32);
const output = {
  transactionHash: '10'.repeat(32),
  intentHash: '34'.repeat(32),
  outputNo: 0,
  owner: bridge,
  type: '00'.repeat(32),
  value: 4n,
};
const coin = {
  utxo: {
    intentHash: output.intentHash,
    outputNo: output.outputNo,
    owner: bridge,
    type: output.type,
    value: output.value,
  },
};
type Wallet = ReturnType<typeof deviceNightDeposit>;
let wallet: Wallet | undefined;
let prepared: NightSendLeg | undefined;
let preparedScope: BrowserRepairWalletArgs | undefined;
let reverts = 0;
let dispatches = 0;

export interface BrowserRepairWalletArgs {
  bindingId: string;
  manifestSha256: string;
  reviewId: string;
  role: 'loser' | 'winner';
}

export async function prepareBrowserRepairWallet(args: BrowserRepairWalletArgs) {
  if (wallet) throw Error('Browser wallet fixture is already prepared.');
  const hash = (args.role === 'loser' ? '89' : '45').repeat(32);
  const identifier = '01' + (args.role === 'loser' ? 'ab' : '67').repeat(32);
  const call = Object.defineProperties(Object.create(ContractCall.prototype) as object, {
    address: { value: target },
    entryPoint: { value: 'deposit_unshielded' },
  });
  const transaction = {
    transactionHash: () => hash,
    identifiers: () => [identifier],
    intents: new Map([
      [
        0,
        {
          intentHash: () => output.intentHash,
          actions: [call],
          guaranteedUnshieldedOffer: { inputs: [coin.utxo], outputs: [] },
        },
      ],
    ]),
  };
  const facade = {
    adoptTransaction: () => ({}),
    balanceUnboundTransaction: async () => ({}),
    signRecipe: async () => ({}),
    finalizeRecipe: async () => ({ serialize: () => Uint8Array.of(7) }),
    submitTransaction: async () => {
      dispatches++;
      return identifier;
    },
    revert: async () => {
      reverts++;
    },
  } as unknown as Parameters<typeof deviceNightDeposit>[0];
  const scope = {
    networkId: 'undeployed' as const,
    source: '36'.repeat(32),
    credentialId: '03'.repeat(32),
    bindingId: args.bindingId as 'acc-s3r1.1-zkir036',
    manifestSha256: args.manifestSha256,
  };
  wallet = deviceNightDeposit(
    facade,
    async () => {
      throw Error('Synthetic browser facade never signs.');
    },
    async () => [coin],
    bridge,
    'undeployed',
    true,
    async () => output,
    (currentScope, original, currentOutput, currentTarget) =>
      exactFencedNightDeposit(currentScope, original, currentOutput, currentTarget, indexedDB),
    () => transaction,
    (owner) => String(owner),
    undefined,
    (currentScope, original, currentOutput, currentTarget, reviewId) =>
      supersededUnfencedNightDeposit(
        currentScope,
        original,
        currentOutput,
        currentTarget,
        reviewId,
        indexedDB,
      ),
  );
  prepared = await wallet.prepare({
    scope,
    target,
    output,
    proven: Uint8Array.of(1),
    repairReviewId: args.reviewId,
  });
  preparedScope = args;
  return prepared;
}

export async function releaseBrowserRepairWallet(reviewId: string) {
  if (!wallet || !prepared) throw Error('Browser wallet fixture is not prepared.');
  return wallet.releaseUnfenced(prepared, reviewId);
}

export async function submitBrowserRepairWallet() {
  if (!wallet || !prepared) throw Error('Browser wallet fixture is not prepared.');
  return wallet.submit(prepared);
}

export async function prepareAgainAfterRelease(reviewId: string) {
  if (!wallet || !preparedScope) throw Error('Browser wallet fixture is not prepared.');
  const scope = {
    networkId: 'undeployed' as const,
    source: '36'.repeat(32),
    credentialId: '03'.repeat(32),
    bindingId: preparedScope.bindingId as 'acc-s3r1.1-zkir036',
    manifestSha256: preparedScope.manifestSha256,
  };
  return wallet.prepare({
    scope,
    target,
    output,
    proven: Uint8Array.of(1),
    repairReviewId: reviewId,
  });
}

export function browserRepairWalletCounts() {
  return { reverts, dispatches };
}
