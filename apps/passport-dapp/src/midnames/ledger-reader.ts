import {
  getContractLedger,
  getTargetFromDomainData,
  queryContractState,
  resolveDomainIdInLedger,
} from '@midnames/sdk/core';
import { createDefaultProvider } from '@midnames/sdk/provider';
import { requireMidnamesV4IndexerPair } from './indexer-endpoints.js';
import { ContractState } from '@midnight-ntwrk/compact-runtime';
import { PassportNameError } from '@input-output-hk/mn-passport-account/names';
import {
  ACC_REGISTRY,
  detectDeployedVersionByCircuit,
  resolveBinding,
  resolvePinnedBinding,
  type AccRegistry,
} from '@input-output-hk/mn-passport-contract';
import { ledger } from '#acc';
import type { MidnamesProfile, MidnamesReads } from './resolver.js';
import type { MidnamesIndexerBlock } from './chain-finality.js';
import {
  MIDNAMES_REGISTRY_VERIFIERS,
  STANDALONE_REGISTRY_VERIFIERS,
  isStandaloneRegistryProfile,
  registryProfile,
  type MidnamesRegistryProfile,
} from './registry-pins.js';

type RegistryProvider = Parameters<typeof getContractLedger>[0];
type DomainRecord = Parameters<typeof getTargetFromDomainData>[0];
type DomainTarget = NonNullable<Awaited<ReturnType<MidnamesReads['readTarget']>>>;

/** Explicit provisional local demo qualification; never a supported SDK binding. */
export interface CandidateAccountQualification {
  readonly bindingId: string;
  readonly manifestSha256: string;
  readonly decodeState: (state: InstanceType<typeof ContractState>) => ReturnType<typeof ledger>;
}

type ContractStateVerifier = (
  address: string,
  block: MidnamesIndexerBlock,
  observed: Uint8Array,
) => Promise<void>;

type LedgerReads = MidnamesReads & {
  readFinalizedBlock(): Promise<MidnamesIndexerBlock>;
  readSupportedTargetAt(
    name: string,
    profile: Readonly<MidnamesProfile>,
    block: MidnamesIndexerBlock,
  ): Promise<DomainTarget | undefined>;
  readSupportedTarget(
    name: string,
    profile: Readonly<MidnamesProfile>,
  ): Promise<DomainTarget | undefined>;
  hasDomain(name: string, profile: Readonly<MidnamesProfile>): Promise<boolean>;
  readSupportedAccountBinding(
    address: string,
    requestedNetwork: string,
  ): Promise<string | undefined>;
  readSupportedNightBalance(address: string, requestedNetwork: string): Promise<bigint | undefined>;
  readClaim(
    name: string,
    profile: Readonly<MidnamesProfile>,
  ): Promise<{ readonly ownerCommitment: string; readonly target: DomainTarget } | undefined>;
  readClaimAt(
    name: string,
    profile: Readonly<MidnamesProfile>,
    block: MidnamesIndexerBlock,
  ): Promise<{ readonly ownerCommitment: string; readonly target: DomainTarget } | undefined>;
  isSupportedAccountAt(
    address: string,
    requestedNetwork: string,
    block: MidnamesIndexerBlock,
  ): Promise<boolean>;
  readSupportedAccountBindingAt(
    address: string,
    requestedNetwork: string,
    block: MidnamesIndexerBlock,
  ): Promise<string | undefined>;
  readSupportedNightBalanceAt(
    address: string,
    requestedNetwork: string,
    block: MidnamesIndexerBlock,
  ): Promise<bigint | undefined>;
};

function readDomainTarget(domain: DomainRecord): DomainTarget {
  try {
    const resolved = getTargetFromDomainData(domain);
    return resolved.type === 'contract'
      ? { kind: 'contract', address: resolved.address }
      : { kind: 'other' };
  } catch {
    throw new PassportNameError('InvalidRecord');
  }
}

function claimFromDomain(
  domain: (DomainRecord & { readonly owner_public_key: Uint8Array }) | undefined,
) {
  if (domain === undefined) return undefined;
  if (domain.owner_public_key.length !== 32) throw new PassportNameError('InvalidRecord');
  return { ownerCommitment: hex(domain.owner_public_key), target: readDomainTarget(domain) };
}

function atBlock(provider: RegistryProvider, selected: MidnamesIndexerBlock): RegistryProvider {
  return {
    ...provider,
    queryContractState: (address) =>
      provider.queryContractState(address, { type: 'blockHash', blockHash: selected.hash }),
  };
}

async function claimAt(
  provider: RegistryProvider,
  readDomain: (
    name: string,
    profile: Readonly<MidnamesProfile>,
    source: RegistryProvider,
    selected: MidnamesIndexerBlock,
  ) => Promise<(DomainRecord & { readonly owner_public_key: Uint8Array }) | undefined>,
  name: string,
  profile: Readonly<MidnamesProfile>,
  block: MidnamesIndexerBlock,
  verifyFinalizedBlock?: (block: MidnamesIndexerBlock) => Promise<void>,
) {
  const selected = await selectFinalizedBlock(block, verifyFinalizedBlock);
  return claimFromDomain(await readDomain(name, profile, atBlock(provider, selected), selected));
}

const hex = (value: Uint8Array): string =>
  Array.from(value, (byte) => byte.toString(16).padStart(2, '0')).join('');
const ADDRESS = /^[a-f0-9]{64}$/;

function nightBalance(
  account: { bindingId: string; ledger: ReturnType<typeof ledger> } | undefined,
  bindingId: string,
): bigint | undefined {
  if (!account || account.bindingId !== bindingId) return undefined;
  const night = new Uint8Array(32);
  return account.ledger.unshielded_balances.member(night)
    ? account.ledger.unshielded_balances.lookup(night)
    : 0n;
}

async function selectFinalizedBlock(
  block: MidnamesIndexerBlock | null | undefined,
  verify?: (block: MidnamesIndexerBlock) => Promise<void>,
): Promise<MidnamesIndexerBlock> {
  if (
    !block ||
    !ADDRESS.test(block.hash) ||
    !Number.isSafeInteger(block.height) ||
    block.height < 0
  )
    throw new PassportNameError('Unavailable');
  const selected = Object.freeze({ height: block.height, hash: block.hash });
  await verify?.(selected);
  return selected;
}

function registryVerifierMap(profile: MidnamesRegistryProfile) {
  return new Map(
    Object.entries(
      isStandaloneRegistryProfile(profile)
        ? STANDALONE_REGISTRY_VERIFIERS
        : MIDNAMES_REGISTRY_VERIFIERS,
    ),
  );
}

async function sha256(value: Uint8Array): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(value))));
}

interface VerifierState {
  operations(): readonly unknown[];
  operation(name: string): { readonly verifierKey: Uint8Array } | undefined;
}

async function matchesVerifiers(
  state: VerifierState,
  entries: ReadonlyMap<string, string>,
): Promise<boolean> {
  if (!entries.size || state.operations().length !== entries.size) return false;
  for (const [name, expected] of entries) {
    const verifier = state.operation(name)?.verifierKey;
    if (!verifier || (await sha256(verifier)) !== expected) return false;
  }
  return true;
}

/** Identify a deployed ACC from its complete circuit-to-verifier assignment. */
export async function detectAccBindingFromState(
  state: VerifierState,
  registry: AccRegistry = ACC_REGISTRY,
): Promise<string | null> {
  const observed: Record<string, string> = Object.create(null);
  const rawNames = state.operations();
  if (!rawNames.length) return null;
  for (const raw of rawNames) {
    let name: string;
    try {
      name =
        typeof raw === 'string'
          ? raw
          : raw instanceof Uint8Array
            ? new TextDecoder('utf-8', { fatal: true }).decode(raw)
            : '';
    } catch {
      return null;
    }
    if (!/^[a-z][a-z0-9_]*$/.test(name) || Object.hasOwn(observed, name)) return null;
    const verifier = state.operation(name)?.verifierKey;
    if (!verifier) return null;
    observed[name] = await sha256(verifier);
  }
  return detectDeployedVersionByCircuit(observed, registry);
}

/** A known provisional roster can be identified for diagnostics without admitting its account. */
export async function admitAccBindingFromState(
  state: VerifierState,
  registry: AccRegistry = ACC_REGISTRY,
): Promise<string | null> {
  const version = await detectAccBindingFromState(state, registry);
  if (!version) return null;
  try {
    resolveBinding(version, registry);
    return version;
  } catch {
    return null;
  }
}

function checkReaderBindings(
  networkId: string,
  bindingId: string,
  profile: MidnamesRegistryProfile,
  candidate: CandidateAccountQualification | undefined,
  additional: string | undefined,
): void {
  if (candidate) {
    const pin = resolvePinnedBinding(candidate.bindingId);
    if (
      networkId !== 'undeployed' ||
      !isStandaloneRegistryProfile(profile) ||
      candidate.bindingId !== bindingId ||
      !pin.provisional ||
      candidate.manifestSha256 !== pin.manifestSha256
    )
      throw new Error('Candidate ACC qualification requires the exact local provisional pin.');
  } else resolveBinding(bindingId);
  if (
    additional !== undefined &&
    (additional !== 'acc-s3r1.1' || candidate?.bindingId !== 'acc-s3r1.1-zkir036')
  )
    throw new Error(
      'Mixed recipient admission requires the exact local candidate and old binding.',
    );
}

export function createMidnamesLedgerReads(
  provider: RegistryProvider,
  networkId: string,
  bindingId: string,
  profileId: MidnamesRegistryProfile = 'midnames-2.1.0',
  candidate?: CandidateAccountQualification,
  verifyFinalizedBlock?: (block: MidnamesIndexerBlock) => Promise<void>,
  verifyContractState?: ContractStateVerifier,
  additionalRecipientBindingId?: string,
): LedgerReads {
  const pinnedProfile = registryProfile(profileId, networkId);
  const registryVerifiers = registryVerifierMap(pinnedProfile);
  checkReaderBindings(networkId, bindingId, pinnedProfile, candidate, additionalRecipientBindingId);
  const readDomain = async (
    name: string,
    profile: Readonly<MidnamesProfile>,
    source: RegistryProvider = provider,
    selected?: MidnamesIndexerBlock,
  ) => {
    if (profile.networkId !== networkId) throw new PassportNameError('InvalidQuery');
    // Check the registry fingerprint and resolve from the same observed state.
    const observed = await source.queryContractState(profile.registryAddress);
    if (!observed) throw new PassportNameError('Unavailable');
    if (selected && verifyContractState)
      await verifyContractState(
        profile.registryAddress,
        selected,
        observed.contractState.serialize(),
      );
    const snapshot: RegistryProvider = {
      ...source,
      async queryContractState(address) {
        if (address !== profile.registryAddress) throw new PassportNameError('InvalidQuery');
        return observed;
      },
    };
    const state = await queryContractState(snapshot, profile.registryAddress);
    if (!state.success) throw new PassportNameError('Unavailable');
    if (!(await matchesVerifiers(state.data, registryVerifiers)))
      throw new PassportNameError('InvalidRecord');

    const registry = await getContractLedger(snapshot, profile.registryAddress);
    if (!registry.success || registry.data.TLD !== 'night')
      throw new PassportNameError('InvalidRecord');
    const id = resolveDomainIdInLedger(registry.data, name);
    if (id === null) return undefined;
    if (!registry.data.id_to_data.member(id)) throw new PassportNameError('InvalidRecord');
    return registry.data.id_to_data.lookup(id);
  };
  const readClaim = async (name: string, profile: Readonly<MidnamesProfile>) =>
    claimFromDomain(await readDomain(name, profile));
  const readClaimAt = (
    name: string,
    profile: Readonly<MidnamesProfile>,
    block: MidnamesIndexerBlock,
  ) => claimAt(provider, readDomain, name, profile, block, verifyFinalizedBlock);
  const supportedAccount = async (
    address: string,
    requestedNetwork: string,
    source: RegistryProvider = provider,
    selected?: MidnamesIndexerBlock,
  ) => {
    if (requestedNetwork !== networkId) return undefined;
    const observed = await source.queryContractState(address);
    if (!observed) return undefined;
    if (selected && verifyContractState)
      await verifyContractState(address, selected, observed.contractState.serialize());
    try {
      const account = observed.contractState.deserialize({ v9: ContractState });
      const detectedBinding = await detectAccBindingFromState(account);
      if (
        !detectedBinding ||
        (detectedBinding !== bindingId && detectedBinding !== additionalRecipientBindingId)
      )
        return undefined;
      if (detectedBinding !== candidate?.bindingId && !(await admitAccBindingFromState(account)))
        return undefined;
      const decoded =
        candidate && detectedBinding === candidate.bindingId
          ? candidate.decodeState(account)
          : ledger(account.data);
      return decoded.booted && decoded.spec_version === 3n
        ? { bindingId: detectedBinding, ledger: decoded }
        : undefined;
    } catch {
      return undefined;
    }
  };
  const readSupportedTargetAt = async (
    name: string,
    profile: Readonly<MidnamesProfile>,
    block: MidnamesIndexerBlock | null | undefined,
  ) => {
    if (profile.networkId !== networkId) throw new PassportNameError('InvalidQuery');
    const selected = await selectFinalizedBlock(block, verifyFinalizedBlock);
    const source = atBlock(provider, selected);
    const domain = await readDomain(name, profile, source, selected);
    if (domain === undefined) return undefined;
    const target = readDomainTarget(domain);
    if (target.kind === 'contract') {
      if (!target.address || !ADDRESS.test(target.address))
        throw new PassportNameError('InvalidRecord');
      if (!(await supportedAccount(target.address, networkId, source, selected)))
        throw new PassportNameError('InvalidRecord');
    }
    return target;
  };
  const supportedAccountAt = async (
    address: string,
    requestedNetwork: string,
    block: MidnamesIndexerBlock,
  ) => {
    const selected = await selectFinalizedBlock(block, verifyFinalizedBlock);
    return supportedAccount(address, requestedNetwork, atBlock(provider, selected), selected);
  };
  return {
    async readTarget(name, profile) {
      return (await readClaim(name, profile))?.target;
    },
    async readSupportedTarget(name, profile) {
      return readSupportedTargetAt(name, profile, await provider.queryBlock());
    },
    readFinalizedBlock: async () =>
      selectFinalizedBlock(await provider.queryBlock(), verifyFinalizedBlock),
    readSupportedTargetAt,
    readClaim,
    readClaimAt,
    async isSupportedAccountAt(address, requestedNetwork, block) {
      return (await supportedAccountAt(address, requestedNetwork, block)) !== undefined;
    },
    async readSupportedAccountBindingAt(address, requestedNetwork, block) {
      return (await supportedAccountAt(address, requestedNetwork, block))?.bindingId;
    },
    async readSupportedNightBalanceAt(address, requestedNetwork, block) {
      return nightBalance(await supportedAccountAt(address, requestedNetwork, block), bindingId);
    },
    async hasDomain(name, profile) {
      return (await readDomain(name, profile)) !== undefined;
    },
    async isSupportedAccount(address, requestedNetwork) {
      return (await supportedAccount(address, requestedNetwork)) !== undefined;
    },
    async readSupportedAccountBinding(address, requestedNetwork) {
      return (await supportedAccount(address, requestedNetwork))?.bindingId;
    },
    async readSupportedNightBalance(address, requestedNetwork) {
      return nightBalance(await supportedAccount(address, requestedNetwork), bindingId);
    },
  };
}

export function createMidnamesIndexer(
  networkId: string,
  indexerUrl: string,
  indexerWsUrl: string,
): RegistryProvider {
  requireMidnamesV4IndexerPair(indexerUrl, indexerWsUrl);
  return createDefaultProvider({ networkId, indexerUrl, indexerWsUrl });
}
