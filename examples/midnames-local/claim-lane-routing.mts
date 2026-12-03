import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  claimDestination,
  claimQuote,
  matchesDestination,
  type ClaimDestination,
} from '../../apps/passport-dapp/src/midnames/claim-quote.ts';
import { claimReceipt } from '../../apps/passport-dapp/src/midnames/claim-receipt.ts';
import {
  claimPreparePath,
  claimPreparedPath,
  claimQuotePath,
  claimRetirePath,
  claimRetireFailurePath,
  claimRetireUnpreparedPath,
  claimStatusPath,
} from '../../apps/passport-dapp/src/midnames/claim-preparation-transport.ts';
import { claimDispatchPath } from '../../apps/passport-dapp/src/midnames/claim-dispatch.ts';
import { createOnce } from './create-once.mts';

const cookieName = (registryAddress: string) => `passport_claim_lane_${registryAddress}`;
const assignmentName = /^claim-lane-assignment-([0-9a-f]{64})\.json$/;
const tokenFormat = /^[0-9a-f]{64}$/;
const laneLimit = 8;

export interface ClaimLane {
  readonly id: string;
  readonly sponsorPort: number;
  readonly ownerPort: number;
}

interface Assignment {
  readonly version: 1;
  readonly networkId: 'undeployed';
  readonly registryAddress: string;
  readonly accountAddress: string;
  readonly laneId: string;
  readonly tokenSha256: string;
}

const digest = (value: string) => createHash('sha256').update(value).digest('hex');

function assignmentPath(directory: string, address: string) {
  return join(directory, `claim-lane-assignment-${digest(address)}.json`);
}

function checkedAssignment(value: unknown, file: string, registryAddress: string): Assignment {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid claim lane assignment.');
  const record = value as Record<string, unknown>;
  if (
    record.version !== 1 ||
    record.networkId !== 'undeployed' ||
    record.registryAddress !== registryAddress ||
    typeof record.accountAddress !== 'string' ||
    !/^[0-9a-f]{64}$/.test(record.accountAddress) ||
    basename(file) !== basename(assignmentPath('', record.accountAddress)) ||
    typeof record.laneId !== 'string' ||
    !/^[a-z0-9][a-z0-9-]{0,39}$/.test(record.laneId) ||
    typeof record.tokenSha256 !== 'string' ||
    !tokenFormat.test(record.tokenSha256) ||
    Object.keys(record).sort().join(',') !==
      'accountAddress,laneId,networkId,registryAddress,tokenSha256,version'
  )
    throw new Error('Invalid claim lane assignment.');
  return record as unknown as Assignment;
}

function cookieToken(header: string | undefined, registryAddress: string) {
  if (!header) return undefined;
  const name = cookieName(registryAddress);
  const matches = header
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${name}=`));
  if (!matches.length) return undefined;
  if (matches.length !== 1) throw new Error('Ambiguous claim lane cookie.');
  const token = matches[0]!.slice(name.length + 1);
  if (!tokenFormat.test(token)) throw new Error('Invalid claim lane cookie.');
  return token;
}

function destination(path: string, value: unknown): ClaimDestination {
  if (path === claimQuotePath) return claimDestination(value);
  if (
    path === claimPreparePath ||
    path === claimPreparedPath ||
    path === claimRetireUnpreparedPath
  ) {
    if (!value || typeof value !== 'object' || !('quote' in value))
      throw new Error('Claim quote is missing.');
    return claimQuote(value.quote);
  }
  if (
    path === claimDispatchPath ||
    path === claimStatusPath ||
    path === claimRetirePath ||
    path === claimRetireFailurePath
  )
    return claimReceipt(value);
  throw new Error('Unknown claim lane operation.');
}

/** Durable, one-account-per-lane allocation. A missing cookie never reassigns an original. */
export function createClaimLaneRouting(
  directory: string,
  registryAddress: string,
  lanes: readonly ClaimLane[],
) {
  if (!/^[0-9a-f]{64}$/.test(registryAddress) || lanes.length < 2 || lanes.length > laneLimit)
    throw new Error('Invalid claim lane configuration.');
  if (
    new Set(lanes.map((lane) => lane.id)).size !== lanes.length ||
    new Set(lanes.flatMap((lane) => [lane.ownerPort, lane.sponsorPort])).size !==
      lanes.length * 2 ||
    lanes.some(
      (lane) =>
        !/^[a-z0-9][a-z0-9-]{0,39}$/.test(lane.id) ||
        ![lane.ownerPort, lane.sponsorPort].every(
          (port) => Number.isInteger(port) && port > 0 && port < 65536 && port !== 5173,
        ),
    )
  )
    throw new Error('Invalid claim lane configuration.');
  const stat = lstatSync(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0)
    throw new Error('Claim lane assignments require a private directory.');
  const byAccount = new Map<string, Assignment>();
  const byLane = new Set<string>();
  const pendingAccounts = new Set<string>();
  const pendingLanes = new Set<string>();
  const entries = readdirSync(directory).filter((entry) => assignmentName.test(entry));
  if (entries.length > laneLimit) throw new Error('Too many claim lane assignments.');
  for (const entry of entries) {
    const file = join(directory, entry);
    const fileStat = lstatSync(file);
    if (
      !fileStat.isFile() ||
      fileStat.isSymbolicLink() ||
      fileStat.nlink !== 1 ||
      (fileStat.mode & 0o077) !== 0
    )
      throw new Error('Unsafe claim lane assignment file.');
    const record = checkedAssignment(JSON.parse(readFileSync(file, 'utf8')), file, registryAddress);
    if (!lanes.some((lane) => lane.id === record.laneId) || byLane.has(record.laneId))
      throw new Error('Claim lane assignment conflicts with the configured wallets.');
    byAccount.set(record.accountAddress, record);
    byLane.add(record.laneId);
  }
  const route = (path: string, input: unknown, cookie?: string) => {
    const request = destination(path, input);
    if (request.registryAddress !== registryAddress)
      throw new Error('Claim registry differs from the lane configuration.');
    const token = cookieToken(cookie, registryAddress);
    let assignment = byAccount.get(request.accountAddress);
    if (!assignment) {
      if (path !== claimQuotePath || token)
        throw new Error('This browser has no claim lane for that account.');
      if (pendingAccounts.has(request.accountAddress))
        throw new Error('A quote for this account is already in progress.');
      const lane = lanes.find(
        (candidate) => !byLane.has(candidate.id) && !pendingLanes.has(candidate.id),
      );
      if (!lane) throw new Error('No independent claim sponsor is available.');
      const newToken = randomBytes(32).toString('hex');
      pendingAccounts.add(request.accountAddress);
      pendingLanes.add(lane.id);
      let active = true;
      const cancelQuote = () => {
        if (!active) return;
        active = false;
        pendingAccounts.delete(request.accountAddress);
        pendingLanes.delete(lane.id);
      };
      return {
        lane,
        cancelQuote,
        completeQuote(raw: unknown) {
          if (!active) throw new Error('The quote lane is no longer reserved.');
          try {
            const issued = claimQuote(raw);
            if (!matchesDestination(issued, request))
              throw new Error('The sponsor quote changed the requested account or name.');
            const record: Assignment = {
              version: 1,
              networkId: 'undeployed',
              registryAddress,
              accountAddress: request.accountAddress,
              laneId: lane.id,
              tokenSha256: digest(newToken),
            };
            createOnce(assignmentPath(directory, request.accountAddress), JSON.stringify(record));
            byAccount.set(request.accountAddress, record);
            byLane.add(lane.id);
            return `${cookieName(registryAddress)}=${newToken}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Strict`;
          } finally {
            cancelQuote();
          }
        },
      };
    }
    if (
      !token ||
      !timingSafeEqual(
        Buffer.from(assignment.tokenSha256, 'hex'),
        Buffer.from(digest(token), 'hex'),
      )
    )
      throw new Error('This browser cannot access the other account claim lane.');
    const lane = lanes.find((candidate) => candidate.id === assignment.laneId);
    if (!lane || !existsSync(assignmentPath(directory, request.accountAddress)))
      throw new Error('The saved claim lane is unavailable.');
    return { lane };
  };
  const owner = (cookie?: string) => {
    const token = cookieToken(cookie, registryAddress);
    if (!token) throw new Error('The owner proof has no claim lane.');
    const hashed = Buffer.from(digest(token), 'hex');
    const assignment = [...byAccount.values()].find((record) =>
      timingSafeEqual(Buffer.from(record.tokenSha256, 'hex'), hashed),
    );
    const lane = lanes.find((candidate) => candidate.id === assignment?.laneId);
    if (!lane) throw new Error('The owner proof claim lane is unavailable.');
    return lane;
  };
  return { route, owner };
}
