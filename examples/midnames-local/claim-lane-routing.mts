import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fsyncSync,
  lstatSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import {
  claimDestination,
  claimQuote,
  matchesDestination,
  type ClaimDestination,
} from '../../apps/passport-dapp/src/midnames/claim-quote.ts';
import {
  claimHex,
  claimReceipt,
  claimReceiptLimit,
  type ClaimReceipt,
} from '../../apps/passport-dapp/src/midnames/claim-receipt.ts';
import {
  claimPreparePath,
  claimAdmissionPath,
  claimPreparedPath,
  claimQuotePath,
  claimRetirePath,
  claimRetireFailurePath,
  claimRetireUnpreparedPath,
  claimStatusPath,
} from '../../apps/passport-dapp/src/midnames/claim-preparation-transport.ts';
import { claimDispatchPath } from '../../apps/passport-dapp/src/midnames/claim-dispatch.ts';
import { createOnce } from './create-once.mts';
import { openClaimDispatch, readClaimRecord } from './claim-dispatch.mts';
import { claimCompletedArchivePath } from './claim-preparation.mts';

const cookieName = (registryAddress: string) => `passport_claim_lane_${registryAddress}`;
const assignmentName = /^claim-lane-assignment-([0-9a-f]{64})\.json$/;
const completedName = /^claim-lane-assignment-completed-([0-9a-f]{64})-([0-9a-f]{64})\.json$/;
const tokenFormat = /^[0-9a-f]{64}$/;
const laneLimit = 8;

export interface ClaimLane {
  readonly id: string;
  readonly sponsorPort: number;
  readonly ownerPort: number;
  /** Private journal that proves an expired, unprepared quote can release this lane. */
  readonly journalDirectory?: string;
}

interface Assignment {
  readonly version: 1;
  readonly networkId: 'undeployed';
  readonly registryAddress: string;
  readonly accountAddress: string;
  readonly laneId: string;
  readonly tokenSha256: string;
  readonly quoteExpiresAt: number;
}

const digest = (value: string) => createHash('sha256').update(value).digest('hex');

function assignmentPath(directory: string, address: string) {
  return join(directory, `claim-lane-assignment-${digest(address)}.json`);
}

function completedPath(directory: string, address: string, transaction: string) {
  return join(directory, `claim-lane-assignment-completed-${digest(address)}-${transaction}.json`);
}

function checkedAssignment(
  value: unknown,
  file: string,
  registryAddress: string,
  completedTransaction?: string,
): Assignment {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid claim lane assignment.');
  const record = value as Record<string, unknown>;
  if (
    record.version !== 1 ||
    record.networkId !== 'undeployed' ||
    record.registryAddress !== registryAddress ||
    typeof record.accountAddress !== 'string' ||
    !/^[0-9a-f]{64}$/.test(record.accountAddress) ||
    basename(file) !==
      basename(
        completedTransaction
          ? completedPath('', record.accountAddress, completedTransaction)
          : assignmentPath('', record.accountAddress),
      ) ||
    typeof record.laneId !== 'string' ||
    !/^[a-z0-9][a-z0-9-]{0,39}$/.test(record.laneId) ||
    typeof record.tokenSha256 !== 'string' ||
    !tokenFormat.test(record.tokenSha256) ||
    typeof record.quoteExpiresAt !== 'number' ||
    !Number.isSafeInteger(record.quoteExpiresAt) ||
    record.quoteExpiresAt <= 0 ||
    Object.keys(record).sort().join(',') !==
      'accountAddress,laneId,networkId,quoteExpiresAt,registryAddress,tokenSha256,version'
  )
    throw new Error('Invalid claim lane assignment.');
  return record as unknown as Assignment;
}

function completedJournal(assignment: Assignment, lane: ClaimLane, receipt: ClaimReceipt): boolean {
  if (
    !lane.journalDirectory ||
    receipt.accountAddress !== assignment.accountAddress ||
    receipt.registryAddress !== assignment.registryAddress
  )
    return false;
  const archive = claimCompletedArchivePath(lane.journalDirectory, receipt);
  if (!existsSync(archive)) return false;
  const archived = openClaimDispatch(archive);
  const marker = readClaimRecord(join(archive, 'claim-indexed-success.json'), claimReceiptLimit);
  return (
    marker !== null &&
    typeof marker === 'object' &&
    !Array.isArray(marker) &&
    'receipt' in marker &&
    'finalizedHash' in marker &&
    Object.keys(marker).sort().join(',') === 'finalizedHash,receipt' &&
    typeof marker.finalizedHash === 'string' &&
    claimHex(marker.finalizedHash) &&
    JSON.stringify(claimReceipt(marker.receipt)) === JSON.stringify(receipt) &&
    JSON.stringify(archived.preparedReceipt()) === JSON.stringify(receipt) &&
    archived.hasFence(receipt)
  );
}

/** Fail closed unless every sponsor quote is expired and no preparation began. */
function quoteOnlyJournal(assignment: Assignment, lane: ClaimLane): boolean {
  if (!lane.journalDirectory || Date.now() <= assignment.quoteExpiresAt) return false;
  const stat = lstatSync(lane.journalDirectory);
  if (!stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0)
    throw new Error('Unsafe claim lane journal.');
  if (process.getuid && stat.uid !== process.getuid())
    throw new Error('Claim lane journal owner differs.');
  const entries = readdirSync(lane.journalDirectory);
  if (!entries.length || entries.length > 256) return false;
  const quoteIds = new Set<string>();
  let currentQuotes = 0;
  for (const entry of entries) {
    if (/^quote-[0-9a-f]{64}\.json$/.test(entry)) {
      const observed = claimQuote(readClaimRecord(join(lane.journalDirectory, entry), 8192));
      if (
        entry !== `quote-${observed.id}.json` ||
        observed.registryAddress !== assignment.registryAddress ||
        observed.expiresAt >= Date.now()
      )
        return false;
      quoteIds.add(observed.id);
      if (observed.accountAddress === assignment.accountAddress) currentQuotes++;
    } else if (/^quote-decision-[0-9a-f]{64}\.json$/.test(entry)) {
      const marker = readClaimRecord(join(lane.journalDirectory, entry), 8192);
      if (
        !marker ||
        typeof marker !== 'object' ||
        !('kind' in marker) ||
        !['refused', 'archive-refused'].includes(String(marker.kind)) ||
        !('digest' in marker) ||
        !claimHex(marker.digest) ||
        Object.keys(marker).sort().join(',') !== 'digest,kind'
      )
        return false;
    } else if (/^quote-unprepared-retired-[0-9a-f]{64}\.json$/.test(entry)) {
      const marker = readClaimRecord(join(lane.journalDirectory, entry), 8192);
      if (
        !marker ||
        typeof marker !== 'object' ||
        !('digest' in marker) ||
        !claimHex(marker.digest) ||
        !('ownerCommitment' in marker) ||
        !claimHex(marker.ownerCommitment) ||
        Object.keys(marker).sort().join(',') !== 'digest,ownerCommitment'
      )
        return false;
    } else {
      return false;
    }
  }
  return (
    currentQuotes > 0 &&
    entries.every((entry) => {
      const id = /^quote-(?:decision|unprepared-retired)-([0-9a-f]{64})\.json$/.exec(entry)?.[1];
      return !id || quoteIds.has(id);
    })
  );
}

function retireQuoteOnlyAssignment(directory: string, assignment: Assignment): void {
  const source = assignmentPath(directory, assignment.accountAddress);
  const archived = join(
    directory,
    `claim-lane-assignment-retired-${digest(assignment.accountAddress)}-${randomBytes(8).toString('hex')}.json`,
  );
  if (existsSync(archived)) throw new Error('Claim lane archive collision.');
  renameSync(source, archived);
  const parent = openSync(directory, 'r');
  try {
    fsyncSync(parent);
  } finally {
    closeSync(parent);
  }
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
    path === claimAdmissionPath ||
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
        (lane.journalDirectory !== undefined &&
          (dirname(lane.journalDirectory) !== join(directory, lane.id) ||
            !['claim-journal', 'claim-journal-candidate'].includes(
              basename(lane.journalDirectory),
            ))) ||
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
  const completedByAccount = new Map<string, { assignment: Assignment; transaction: string }>();
  const byLane = new Set<string>();
  const pendingAccounts = new Set<string>();
  const pendingLanes = new Set<string>();
  const activeLanes = new Map<string, number>();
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
  const completedEntries = readdirSync(directory).filter((entry) => completedName.test(entry));
  if (completedEntries.length > 256) throw new Error('Too many completed claim lane assignments.');
  for (const entry of completedEntries) {
    const file = join(directory, entry);
    const fileStat = lstatSync(file);
    if (
      !fileStat.isFile() ||
      fileStat.isSymbolicLink() ||
      fileStat.nlink !== 1 ||
      (fileStat.mode & 0o077) !== 0
    )
      throw new Error('Unsafe completed claim lane assignment.');
    const transaction = completedName.exec(entry)![2]!;
    const record = checkedAssignment(
      JSON.parse(readFileSync(file, 'utf8')),
      file,
      registryAddress,
      transaction,
    );
    const lane = lanes.find((candidate) => candidate.id === record.laneId);
    const marker = lane?.journalDirectory
      ? readClaimRecord(
          join(
            dirname(lane.journalDirectory),
            `claim-journal-completed-${transaction}`,
            'claim-indexed-success.json',
          ),
          claimReceiptLimit,
        )
      : undefined;
    const receipt =
      marker && typeof marker === 'object' && 'receipt' in marker
        ? claimReceipt(marker.receipt)
        : undefined;
    if (
      !lane ||
      byAccount.has(record.accountAddress) ||
      completedByAccount.has(record.accountAddress) ||
      !receipt ||
      receipt.transaction.sha256 !== transaction ||
      !completedJournal(record, lane, receipt)
    )
      throw new Error('Completed claim lane assignment lacks its confirmed original.');
    completedByAccount.set(record.accountAddress, { assignment: record, transaction });
  }
  const retireCompleted = (input: unknown): boolean => {
    const receipt = claimReceipt(input);
    const assignment = byAccount.get(receipt.accountAddress);
    const lane = lanes.find((candidate) => candidate.id === assignment?.laneId);
    if (
      !assignment ||
      !lane?.journalDirectory ||
      activeLanes.has(lane.id) ||
      pendingLanes.has(lane.id) ||
      openClaimDispatch(lane.journalDirectory).preparedReceipt() !== undefined ||
      readdirSync(lane.journalDirectory).length !== 0 ||
      !completedJournal(assignment, lane, receipt)
    )
      return false;
    const target = completedPath(directory, receipt.accountAddress, receipt.transaction.sha256);
    if (existsSync(target)) throw new Error('Completed claim lane assignment already exists.');
    renameSync(assignmentPath(directory, receipt.accountAddress), target);
    const parent = openSync(directory, 'r');
    try {
      fsyncSync(parent);
    } finally {
      closeSync(parent);
    }
    byAccount.delete(receipt.accountAddress);
    byLane.delete(lane.id);
    completedByAccount.set(receipt.accountAddress, {
      assignment,
      transaction: receipt.transaction.sha256,
    });
    return true;
  };
  // The sponsor may archive an indexed success before the next browser asks
  // for a quote. In that case the active journal is empty, so polling it alone
  // cannot release the old assignment. Recheck only exact archived successes.
  const retireArchivedCompleted = (): number => {
    let retired = 0;
    for (const assignment of [...byAccount.values()]) {
      const lane = lanes.find((candidate) => candidate.id === assignment.laneId);
      if (!lane?.journalDirectory) continue;
      const parent = dirname(lane.journalDirectory);
      const archives = readdirSync(parent).filter((entry) =>
        /^claim-journal-completed-[0-9a-f]{64}$/.test(entry),
      );
      if (archives.length > 256) throw new Error('Too many completed claim journals.');
      for (const archive of archives) {
        const marker = readClaimRecord(
          join(parent, archive, 'claim-indexed-success.json'),
          claimReceiptLimit,
        );
        if (!marker || typeof marker !== 'object' || !('receipt' in marker)) continue;
        const receipt = claimReceipt(marker.receipt);
        if (receipt.accountAddress !== assignment.accountAddress) continue;
        if (archive !== `claim-journal-completed-${receipt.transaction.sha256}`)
          throw new Error('Completed claim journal transaction differs.');
        if (retireCompleted(receipt)) retired++;
        break;
      }
    }
    return retired;
  };
  const route = (path: string, input: unknown, cookie?: string) => {
    const request = destination(path, input);
    if (request.registryAddress !== registryAddress)
      throw new Error('Claim registry differs from the lane configuration.');
    const token = cookieToken(cookie, registryAddress);
    let assignment = byAccount.get(request.accountAddress);
    if (assignment && path === claimQuotePath && !token) {
      const lane = lanes.find((candidate) => candidate.id === assignment?.laneId);
      if (lane && !activeLanes.has(lane.id) && quoteOnlyJournal(assignment, lane)) {
        retireQuoteOnlyAssignment(directory, assignment);
        byAccount.delete(request.accountAddress);
        byLane.delete(lane.id);
        assignment = undefined;
      }
    }
    if (!assignment) {
      const completed = completedByAccount.get(request.accountAddress);
      if (completed) {
        const receipt = path === claimStatusPath ? claimReceipt(input) : undefined;
        const lane = lanes.find((candidate) => candidate.id === completed.assignment.laneId);
        if (
          !receipt ||
          receipt.transaction.sha256 !== completed.transaction ||
          !token ||
          !timingSafeEqual(
            Buffer.from(digest(token), 'hex'),
            Buffer.from(completed.assignment.tokenSha256, 'hex'),
          ) ||
          !lane ||
          !completedJournal(completed.assignment, lane, receipt)
        )
          throw new Error('This completed claim lane permits only its original status.');
        return { lane, release: () => {} };
      }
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
            if (issued.expiresAt <= Date.now())
              throw new Error('The sponsor quote has already expired.');
            const record: Assignment = {
              version: 1,
              networkId: 'undeployed',
              registryAddress,
              accountAddress: request.accountAddress,
              laneId: lane.id,
              tokenSha256: digest(newToken),
              quoteExpiresAt: issued.expiresAt,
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
    if (!token) throw new Error('Claim lane cookie is missing for this account.');
    if (
      !timingSafeEqual(
        Buffer.from(assignment.tokenSha256, 'hex'),
        Buffer.from(digest(token), 'hex'),
      )
    )
      throw new Error('This browser cannot access the other account claim lane.');
    const lane = lanes.find((candidate) => candidate.id === assignment.laneId);
    if (!lane || !existsSync(assignmentPath(directory, request.accountAddress)))
      throw new Error('The saved claim lane is unavailable.');
    activeLanes.set(lane.id, (activeLanes.get(lane.id) ?? 0) + 1);
    let active = true;
    const release = () => {
      if (!active) return;
      active = false;
      const count = activeLanes.get(lane.id);
      if (count === 1) activeLanes.delete(lane.id);
      else if (count) activeLanes.set(lane.id, count - 1);
    };
    return { lane, release };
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
  return { route, owner, retireCompleted, retireArchivedCompleted };
}
