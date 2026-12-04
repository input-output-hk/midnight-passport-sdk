// What each demo action is, how many passkey prompts it asks for and which stages it goes
// through. Data only, no DOM: ui.ts renders it and event-log.ts times it from the connector's events.
import type { PassportStep } from '@input-output-hk/mn-passport-protocol';

export type ActionId =
  | 'unlockOwner'
  | 'unlockRoutine'
  | 'startSession'
  | 'endSession'
  | 'revokeSession'
  | 'create'
  | 'open'
  | 'openAt'
  | 'refresh'
  | 'holdings'
  | 'prepareJoiner'
  | 'roster'
  | 'grantRoster'
  | 'prepareGrantee'
  | 'issueGrant'
  | 'exportGrant'
  | 'spendGrant'
  | 'revokeGrant'
  | 'recoverGrants'
  | 'enrollDevice'
  | 'removeDevice'
  | 'rotate'
  | 'wallet'
  | 'walletRefresh'
  | 'walletDust'
  | 'fund'
  | 'withdraw'
  | 'sendNamedNight';

/** A prompt count, or a range when it depends on the passkey provider. */
export type PromptCount = number | readonly [min: number, max: number];

/**
 * Historical prompt estimates retained for legacy fixture tests. Nonzero values are NOT
 * current budgets: the sealed demo displays purposes and provider-dependent notices instead.
 * - Create: 2 (create, verify) when the provider returns PRF at creation, as Google Password
 *   Manager is expected to; otherwise 3 (create, verify, PRF).
 * - Current sealed accounts vary with the provider and publication state; the UI shows a
 *   qualitative prompt note for create and open instead of these legacy estimates.
 * - Wallet: one fresh request when locked, including discoverable PRF without an account;
 *   an active routine lease uses no request.
 */
export const PASSKEY_PROMPTS = {
  unlockOwner: 1,
  unlockRoutine: 1,
  startSession: 1,
  endSession: 0,
  revokeSession: 1,
  create: [2, 3],
  open: [1, 2],
  openAt: [1, 2],
  refresh: 0,
  holdings: 1,
  prepareJoiner: 2,
  roster: 0,
  grantRoster: 0,
  prepareGrantee: 2,
  issueGrant: 1,
  exportGrant: 1,
  spendGrant: 1,
  revokeGrant: 1,
  recoverGrants: 1,
  enrollDevice: 1,
  removeDevice: 1,
  rotate: 1,
  fund: 0,
  withdraw: 1,
  sendNamedNight: [0, 1],
  walletRefresh: 0,
  walletDust: 0,
  walletWithAccount: 1,
  walletWithoutAccount: 1,
} as const satisfies Record<string, PromptCount>;

export const promptsFor = (action: ActionId, accountOpen: boolean): PromptCount =>
  action === 'wallet'
    ? accountOpen
      ? PASSKEY_PROMPTS.walletWithAccount
      : PASSKEY_PROMPTS.walletWithoutAccount
    : PASSKEY_PROMPTS[action];

/** Durations measured in the recorded runs (experiments/acc-0.35/results/x9-*). */
export const DEPLOY_ESTIMATE_S = 180;
export const ACTIVATION_ESTIMATE_S = 25;
export const ROTATION_ESTIMATE_S = 60;

export interface StageDef {
  readonly id: string;
  readonly label: string;
  /** Known duration: the progress bar fills against it. Without one the stage is indeterminate. */
  readonly estimateMs?: number;
}

export interface FlowDef {
  readonly title: string;
  readonly summary: string;
  readonly stages: readonly StageDef[];
}

const read: StageDef = { id: 'read', label: 'Read the account from the chain' };

export const FLOWS: Record<ActionId, FlowDef> = {
  unlockOwner: {
    title: 'Unlock account',
    summary:
      'Unlock a deterministic JubJub owner. Critical operations still require fresh passkey approval. Existing P-256 accounts need explicit first enrollment; local timeout does not revoke it.',
    stages: [
      { id: 'unlock', label: 'Unlock the passkey PRF' },
      { id: 'verify', label: 'Verify or enroll the JubJub owner' },
    ],
  },
  unlockRoutine: {
    title: 'Unlock quick actions',
    summary:
      'Keep reading and built-in wallet keys in memory for a bounded session, and derive a separate JubJub key. No transfer permission is granted.',
    stages: [{ id: 'unlock', label: 'Unlock routine keys with the account passkey' }],
  },
  startSession: {
    title: 'Authorize JubJub session',
    summary:
      'Your owner key approves the recipient, limits and expiry. This adds a scoped signing permission, not another owner.',
    stages: [{ id: 'authorize', label: 'Derive session key and issue the expiring grant' }],
  },
  endSession: {
    title: 'Lock local session',
    summary:
      'Stop signing here immediately. The on-chain grant remains until expiry or confirmed revocation; submitted transfers are not undone.',
    stages: [{ id: 'lock', label: 'Dispose the local signing key' }],
  },
  revokeSession: {
    title: 'Revoke session grant',
    summary:
      'Lock the local key and use your owner key to revoke the grant. Permission ends when revocation is confirmed on chain.',
    stages: [{ id: 'revoke', label: 'Approve and confirm grant revocation' }],
  },
  create: {
    title: 'Create account',
    summary: `Creates a passkey, deploys a Passport account for it (about ${DEPLOY_ESTIMATE_S / 60} min, fees sponsored) and installs the passkey as its first device.`,
    stages: [
      { id: 'passkey', label: 'Create and verify the passkey' },
      { id: 'prf', label: 'Prepare account keys (PRF)' },
      {
        id: 'deploy',
        label: 'Deploy the account (10 waves)',
        estimateMs: DEPLOY_ESTIMATE_S * 1000,
      },
      {
        id: 'activate',
        label: 'Activate the first device',
        estimateMs: ACTIVATION_ESTIMATE_S * 1000,
      },
      read,
    ],
  },
  open: {
    title: 'Open with passkey',
    summary:
      "Reopens this passkey's account and checks its sealed viewing secret against the live ACC key.",
    stages: [{ id: 'identify', label: 'Choose the passkey and check it against the chain' }, read],
  },
  openAt: {
    title: 'Open by ACC address',
    summary:
      'Opens a known ACC with an enrolled passkey and checks its sealed viewing key against the live contract. The address alone grants no access.',
    stages: [{ id: 'identify', label: 'Verify this passkey in the known ACC' }, read],
  },
  refresh: {
    title: 'Refresh ACC state',
    summary: 'Reads the live ACC counters and, when funding is enabled, its unshielded balances.',
    stages: [{ id: 'read', label: 'Read live ACC state and balances' }],
  },
  holdings: {
    title: 'Read shielded holdings',
    summary:
      'Open the sealed ACC inbox with this passkey and display only coins whose commitments match chain outputs held by the ACC.',
    stages: [{ id: 'verify', label: 'Open inbox and verify held outputs against the indexer' }],
  },
  prepareJoiner: {
    title: 'Prepare joining device',
    summary:
      'On a second browser, create a passkey and export only its public reader and authoriser keys.',
    stages: [{ id: 'passkey', label: 'Create joiner passkey and derive public keys' }],
  },
  roster: {
    title: 'Read device roster',
    summary: 'Read live ACC device commitments and epoch from the chain.',
    stages: [read],
  },
  grantRoster: {
    title: 'Read grant roster',
    summary: 'Read live ACC grant IDs, status, read access and generation from the chain.',
    stages: [read],
  },
  prepareGrantee: {
    title: 'Prepare grant holder',
    summary:
      'In a separate browser, create a grant-holder passkey and copy its public JubJub key to the ACC owner.',
    stages: [{ id: 'passkey', label: 'Create grantee passkey and derive its public key' }],
  },
  issueGrant: {
    title: 'Issue scoped grant',
    summary:
      'Let a named JubJub grantee withdraw one localnet asset to one fixed Midnight address, within explicit per-call and total caps.',
    stages: [
      { id: 'review', label: 'Check the live grant roster and review the scope' },
      { id: 'submit', label: 'Sign, prove and publish the grant' },
      read,
    ],
  },
  exportGrant: {
    title: 'Export grant opening',
    summary:
      'Unlock the owner journal, verify the active grant against the chain, and hand its opening directly to the named grantee.',
    stages: [
      { id: 'review', label: 'Verify active grant and owner journal' },
      { id: 'export', label: 'Open the sealed opening with authenticated owner keys' },
    ],
  },
  spendGrant: {
    title: 'Spend scoped grant',
    summary:
      'In the holder browser, import the opening, verify its live ACC scope and spend counter, then sign with the grantee passkey.',
    stages: [
      { id: 'read', label: 'Check the live scoped grant' },
      { id: 'review', label: 'Review fixed recipient, amount and remaining cap' },
      { id: 'submit', label: 'Sign, prove and confirm the ACC spend' },
    ],
  },
  revokeGrant: {
    title: 'Revoke scoped grant',
    summary: 'Revoke one active grant ID and verify its inactive tombstone on chain.',
    stages: [
      { id: 'review', label: 'Check the live grant roster and review the ID' },
      { id: 'submit', label: 'Sign and confirm the revocation' },
      read,
    ],
  },
  recoverGrants: {
    title: 'Recover pending grants',
    summary:
      'Resume publication of this browser’s encrypted staged grant openings after checking the live ACC.',
    stages: [{ id: 'recover', label: 'Check live grants and publish staged openings' }, read],
  },
  enrollDevice: {
    title: 'Enroll joining device',
    summary:
      'Review the joiner fingerprint, then sign and confirm its ACC entry and sealed key delivery.',
    stages: [
      { id: 'review', label: 'Validate handoff and read live roster' },
      { id: 'submit', label: 'Sign with the selected owner and enroll' },
      read,
    ],
  },
  removeDevice: {
    title: 'Remove device entry',
    summary:
      'Rotate sealed keys and remove one live commitment. This cannot guarantee full compromised-key revocation or erase previously learned data.',
    stages: [
      { id: 'review', label: 'Read and review the live device roster' },
      { id: 'submit', label: 'Rotate keys and remove the selected entry' },
      read,
    ],
  },
  rotate: {
    title: 'Rotate sealed viewing key',
    summary:
      'Review live devices, holdings and read grants, then seal a new viewing secret to every surviving reader.',
    stages: [
      { id: 'review', label: 'Read live devices, holdings and grants' },
      {
        id: 'submit',
        label: 'Seal fresh keys, sign and submit',
        estimateMs: ROTATION_ESTIMATE_S * 1000,
      },
      read,
    ],
  },
  wallet: {
    title: 'Connect built-in wallet',
    summary:
      "A read-only wallet seeded from the passkey's PRF, connected through the DApp Connector API.",
    stages: [
      { id: 'config', label: 'Read the service configuration' },
      { id: 'seed', label: 'Confirm the passkey and derive the wallet seed (PRF)' },
      { id: 'sync', label: 'Start the wallet and read its addresses' },
      { id: 'balances', label: 'Wait for sync and read balances' },
    ],
  },
  walletRefresh: {
    title: 'Refresh wallet balance',
    summary:
      'Read current NIGHT, token and DUST balances from the connected wallet after indexer sync, without another passkey prompt.',
    stages: [{ id: 'balances', label: 'Wait for wallet sync and refresh balances' }],
  },
  walletDust: {
    title: 'Enable wallet DUST generation',
    summary:
      'Register this wallet’s NIGHT output to produce DUST for transaction fees. Review and submit one separate Ledger 9 transaction.',
    stages: [
      { id: 'review', label: 'Review wallet NIGHT and DUST registration' },
      { id: 'registration', label: 'Prepare and submit one DUST registration' },
      { id: 'finality', label: 'Verify the original transaction on the finalized chain' },
    ],
  },
  fund: {
    title: 'Fund Passport account',
    summary:
      'Deposits the selected localnet asset (NIGHT or a test token) from the demo funding wallet into the open Passport account.',
    stages: [{ id: 'deposit', label: 'Deposit and confirm the ACC balance' }],
  },
  withdraw: {
    title: 'Withdraw from Passport account',
    summary:
      'Move an unshielded ACC asset to an explicit Midnight user address. Review the network, destination, asset and amount before passkey consent.',
    stages: [
      { id: 'balance', label: 'Read fresh ACC balance' },
      { id: 'review', label: 'Review and confirm transfer details' },
      { id: 'submit', label: 'Sign with passkey, prove and submit' },
      { id: 'read', label: 'Read confirmed ACC state and balance' },
    ],
  },
  sendNamedNight: {
    title: 'Send NIGHT by name',
    summary:
      'Resolve a .night name to a supported Passport ACC, review the exact route, then withdraw NIGHT to the device wallet and deposit that same output into the named ACC. Resume only the original pending legs.',
    stages: [
      { id: 'resolve', label: 'Read the named ACC and original payment journal' },
      { id: 'review', label: 'Review the name, ACC, bridge, amount and both operations' },
      { id: 'withdraw', label: 'Fence and submit the owner withdrawal' },
      { id: 'deposit', label: 'Prove, fence and submit the exact ACC deposit' },
      { id: 'reconcile', label: 'Read both original transaction outcomes' },
    ],
  },
};

/**
 * The connector's progress events (`onEvent`) that start a stage of an action: the stage begins
 * at the event's own time. Every other step is noted on the running stage with its duration.
 */
export const EVENT_STAGES: Readonly<Record<ActionId, Partial<Record<PassportStep, string>>>> = {
  unlockRoutine: {},
  unlockOwner: {},
  startSession: {},
  endSession: {},
  revokeSession: {},
  create: {
    'passkey.create': 'passkey',
    'passkey.prf': 'prf',
    deploy: 'deploy',
    activate: 'activate',
  },
  open: {},
  openAt: {},
  refresh: {},
  holdings: {},
  prepareJoiner: {},
  roster: {},
  grantRoster: {},
  prepareGrantee: {},
  issueGrant: {},
  exportGrant: {},
  spendGrant: {},
  revokeGrant: {},
  recoverGrants: {},
  enrollDevice: {},
  removeDevice: {},
  rotate: {},
  wallet: {},
  walletDust: {},
  walletRefresh: {},
  fund: {},
  withdraw: {},
  sendNamedNight: {},
};

export const promptCountText = (n: PromptCount): string =>
  typeof n === 'number' ? String(n) : n[0] === n[1] ? String(n[0]) : `${n[0]}–${n[1]}`;

export const promptLabel = (n: PromptCount): string => {
  const max = typeof n === 'number' ? n : n[1];
  if (max === 0) return 'No passkey prompt';
  return `${promptCountText(n)} passkey prompt${max === 1 ? '' : 's'}`;
};

export interface PlainError {
  readonly code: string;
  readonly message: string;
  /** What it means for the person at the demo, in plain language. */
  readonly hint: string;
  /** Validated public evidence of acceptance, never arbitrary error/cause fields. */
  readonly submission?: { readonly txHash: string; readonly grantId?: string };
}

const HINTS: Readonly<Record<string, string>> = {
  UserCancelled:
    'The passkey step did not complete. Earlier transactions may already have been submitted; inspect the operation log and reconcile before retrying.',
  UnsupportedAuthenticator:
    'This passkey cannot derive keys (no PRF support). Use a passkey saved in Google Password Manager or iCloud Keychain.',
  AccountNotFound:
    'No Passport account for this passkey on this network. After a chain reset the directory may be stale.',
  InvalidAccountAddress: 'Enter a 64-character lowercase hexadecimal Passport ACC address.',
  ArtefactIntegrity:
    "The service's contract artefacts do not match the ones this page was built for. Restart both with the same manifest.",
  ProverUnavailable:
    'The proving service did not answer in time. It may be busy with a deployment; wait, then retry.',
  MutationUnsettled:
    'Keep this passkey and local site data. An account deployment may already be on chain; the operator must reconcile the original waves before another account attempt.',
  SponsorRejected: 'The service refused to sponsor the transaction.',
  FundingAssetUnavailable: 'The funding wallet needs more of this asset. No transfer was started.',
  FundingWalletUnavailable:
    'The funding wallet is not ready. No transfer was started. Try again after it synchronizes.',
  FundingRequestReleased:
    'The previous request was reconciled without ACC credit. Its ID is retired; click Fund Passport account again for a new deposit.',
  FundingRejected:
    'The funding service refused or could not confirm this deposit. Check the operation log; a pending request needs operator reconciliation before another attempt.',
  NetworkMismatch: 'The service is on a different network from this page.',
  NightDepositInterrupted:
    'The withdrawal has an original transaction ID. Keep this site data and resume only its deposit after finality; do not withdraw again.',
  NightPaymentDeclined: 'The named payment was declined before either transaction started.',
  NightUnsupportedRoute:
    'This local demo can send only a positive NIGHT amount to another Passport ACC by name. No payment was started.',
  NightNameUnavailable:
    'This name has no supported Passport ACC contract target on the configured registry. No payment was started.',
  NightNameChanged:
    'The named destination changed after review. Check the new ACC address and review the payment again. No payment was started.',
  NightSelfRecipient:
    'This name resolves to the open Passport ACC. Choose a different recipient. No payment was started.',
  NightRecipientUnsupported:
    'The named contract is not an activated ACC with this supported binding. No payment was started.',
  NightSourceUnsupported:
    'The open Passport ACC is not available for this NIGHT route. No payment was started.',
  NightInsufficientBalance:
    'The open Passport ACC does not hold enough NIGHT for this amount. No payment was started.',
  InternalError: 'Something went wrong inside the connector.',
};

const NAME_HINTS: Readonly<Record<string, string>> = {
  InvalidQuery:
    'Check the exact .night name, network and registry before sending. No payment was started.',
  InvalidRecord:
    'The naming record or its ACC binding is invalid for this route. No payment was started.',
  Expired: 'The naming record expired. Resolve it again before sending; no payment was started.',
  Unavailable:
    'The naming provider could not be checked. This does not mean the name is free; no payment was started.',
};

/** Reject malformed addresses before opening a passkey ceremony. */
export function knownAccAddress(value: string): string {
  const address = value.trim();
  if (!/^[0-9a-f]{64}$/.test(address)) {
    const error = new Error('ACC address must be 32-byte lowercase hex.');
    error.name = 'InvalidAccountAddress';
    throw error;
  }
  return address;
}

/** Turns anything thrown into a code, the raw message and a plain-language hint. */
export function plainError(e: unknown, serviceUrl: string): PlainError {
  // A thrown null or undefined is a value too: narrow it to an empty object.
  const err = (e ?? {}) as {
    code?: unknown;
    message?: unknown;
    name?: unknown;
    txHash?: unknown;
    grantId?: unknown;
  };
  const code =
    typeof err.code === 'string' ? err.code : typeof err.name === 'string' ? err.name : 'Error';
  const message = typeof err.message === 'string' && err.message ? err.message : String(e);
  // An unreachable service reads as an internal error from the connector: say what it is.
  const unreachable = /unreachable|failed to fetch|networkerror|load failed/i.test(message);
  const submission =
    typeof err.txHash === 'string' && /^[0-9a-f]{64}(?:[0-9a-f]{2})?$/i.test(err.txHash)
      ? {
          txHash: err.txHash,
          ...(typeof err.grantId === 'string' &&
            /^[0-9a-f]{64}$/.test(err.grantId) && { grantId: err.grantId }),
        }
      : undefined;
  const hint = submission
    ? `A transaction was submitted (${submission.txHash}), but this attempt did not confirm completion. Inspect that same transaction and reconcile before retrying.`
    : code === 'TransferInvalid' || code === 'NightOwnerPreSubmitRefused'
      ? message
      : code === 'AccountNotFound' && /not the passkey this account was created with/i.test(message)
        ? message
        : unreachable
          ? `Could not reach the Passport service at ${serviceUrl}. Is it running, and is this page at http://localhost:5173?`
          : ((err.name === 'PassportNameError' ? NAME_HINTS[code] : undefined) ??
            HINTS[code] ??
            'Unexpected error; see the message below.');
  return { code, message, hint, ...(submission && { submission }) };
}

/** The visible failure status must preserve the specific recovery action for an unsettled create. */
function failedActionExplanation(
  action: ActionId,
  error: ReturnType<typeof plainError>,
  outcome: string | undefined,
  deployedCreation: boolean,
): string {
  if (action === 'open' && error.code === 'MutationUnsettled')
    return 'The original account activation is not visible yet. Keep this passkey and log in again later to check it. Do not sign up again.';
  if (deployedCreation)
    return 'The account was deployed, but setup is incomplete or unconfirmed. Log in with the same passkey to check the original account before continuing. Do not sign up again.';
  if (action === 'create' && error.code === 'MutationUnsettled') return error.hint;
  if (action === 'sendNamedNight' && error.code === 'NightOwnerPreSubmitRefused')
    return error.message;
  if (outcome === 'unknown')
    return 'The transaction outcome is unknown. Keep the original IDs and reconcile in Audit.';
  if (outcome === 'cancelled')
    return 'The attempt was cancelled. Earlier effects may remain; inspect Audit.';
  return error.hint;
}
export function failedActionStatus(
  action: ActionId,
  error: ReturnType<typeof plainError>,
  outcome: string | undefined,
  deployedCreation: boolean,
): string {
  return `${FLOWS[action].title} attempt failed. ${failedActionExplanation(action, error, outcome, deployedCreation)} (${error.code})`;
}

export const formatDuration = (ms: number): string => {
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
};

export const formatClock = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
