import { Transaction } from '@midnightntwrk/ledger-v9';
import type { NightBridgeTransaction } from './night-bridge-output.js';
import { observedNightDepositIntent } from './night-deposit-observation.js';
import type { NightSendLeg } from './night-send.js';

const HEX = /^[a-f0-9]{64}$/;
const NODE_HASH = /^0x[a-f0-9]{64}$/;
const ID = /^[a-f0-9]{66}$/;
const BLOCK_NUMBER = /^0x[0-9a-f]+$/;
const MAX_REPLY_BYTES = 16 * 1024 * 1024;
const MAX_ORIGINAL_BYTES = 4 * 1024 * 1024;
const MAX_BLOCKS = 4096;
const MAX_SCAN_MS = 120_000;
const INDEXER_BLOCK =
  'query NightTerminalBlock($offset: BlockOffset) { block(offset:$offset) { hash height timestamp } }';
const INDEXER_ORIGINAL =
  'query NightTerminalOriginal($offset: TransactionOffset!) { transactions(offset:$offset) { hash } }';

export interface Anchor {
  readonly height: number;
  readonly hash: string;
}

interface ScanRequest {
  readonly original: Uint8Array;
  readonly leg: NightSendLeg;
  readonly target: string;
  /** Node-canonical block observed before the original could be submitted. */
  readonly beforeSubmit: Anchor;
  /** An already finalized block after the TTL; narrows scans of older originals. */
  readonly throughHeight?: number;
  readonly nodeUrl: string;
  readonly indexerUrl: string;
  readonly request?: typeof fetch;
  readonly decode?: (raw: Uint8Array) => NightBridgeTransaction;
}

type Rpc = (method: string, params?: unknown[]) => Promise<unknown>;

function exactLoopback(value: string, indexer: boolean): void {
  const url = new URL(value);
  if (
    url.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    (indexer ? url.pathname !== '/api/v4/graphql' : url.pathname !== '/') ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  )
    throw new Error('The terminal scan requires explicit loopback Ledger 9 endpoints.');
}

async function boundedJson(
  request: typeof fetch,
  url: string,
  body: unknown,
): Promise<Record<string, unknown>> {
  const response = await request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok || !response.body) throw new Error('The terminal scan provider is unavailable.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let content = '';
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) {
        const value: unknown = JSON.parse(content + decoder.decode());
        if (!value || typeof value !== 'object' || Array.isArray(value)) break;
        return value as Record<string, unknown>;
      }
      bytes += next.value.byteLength;
      if (bytes > MAX_REPLY_BYTES) break;
      content += decoder.decode(next.value, { stream: true });
    }
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  throw new Error('The terminal scan provider returned an invalid or oversized result.');
}

function checkedOriginal(input: ScanRequest): number {
  const { original, leg, target, beforeSubmit } = input;
  if (
    !(original instanceof Uint8Array) ||
    original.length === 0 ||
    original.length > MAX_ORIGINAL_BYTES ||
    !HEX.test(leg.hash) ||
    !Array.isArray(leg.identifiers) ||
    leg.identifiers.length === 0 ||
    leg.identifiers.length > 32 ||
    leg.identifiers.some((id) => !ID.test(id)) ||
    new Set(leg.identifiers).size !== leg.identifiers.length ||
    !HEX.test(target) ||
    !Number.isSafeInteger(beforeSubmit.height) ||
    beforeSubmit.height < 0 ||
    !HEX.test(beforeSubmit.hash)
  )
    throw new Error('The terminal scan has no exact saved original and pre-submit anchor.');
  const decode =
    input.decode ??
    ((raw: Uint8Array) =>
      Transaction.deserialize('signature', 'proof', 'binding', raw) as NightBridgeTransaction);
  const transaction = decode(original);
  if (
    transaction.transactionHash() !== leg.hash ||
    JSON.stringify(transaction.identifiers()) !== JSON.stringify(leg.identifiers)
  )
    throw new Error('The terminal scan original differs from its saved transaction IDs.');
  const depositId = observedNightDepositIntent(transaction, target);
  const intents = [...(transaction.intents ?? [])];
  const deposit = intents.find(([id]) => id === depositId)?.[1];
  const call = deposit?.actions?.[0] as
    { readonly guaranteedTranscript?: unknown; readonly fallibleTranscript?: unknown } | undefined;
  if (!call?.guaranteedTranscript || call.fallibleTranscript)
    throw new Error('The terminal scan requires the pinned guaranteed ACC deposit call.');
  const expiries = intents.map(([, intent]) => (intent as { readonly ttl?: Date }).ttl?.getTime());
  if (expiries.some((ttl) => !Number.isSafeInteger(ttl)))
    throw new Error('The original has no exact intent TTL.');
  return Math.max(...(expiries as number[]));
}

function nodeReader(request: typeof fetch, url: string): Rpc {
  return async (method: string, params: unknown[] = []) => {
    const body = await boundedJson(request, url, {
      jsonrpc: '2.0',
      id: 1,
      method,
      params,
    });
    if (body.jsonrpc !== '2.0' || body.id !== 1 || body.error !== undefined)
      throw new Error('The terminal scan node RPC refused a block read.');
    return body.result;
  };
}

async function scanBounds(input: ScanRequest, rpc: Rpc, expiresAt: number, request: typeof fetch) {
  const finalizedHash = await rpc('chain_getFinalizedHead');
  if (typeof finalizedHash !== 'string' || !NODE_HASH.test(finalizedHash))
    throw new Error('The terminal scan has no finalized node head.');
  const header = await rpc('chain_getHeader', [finalizedHash]);
  const number =
    header && typeof header === 'object' && !Array.isArray(header)
      ? (header as Record<string, unknown>).number
      : undefined;
  if (typeof number !== 'string' || !BLOCK_NUMBER.test(number))
    throw new Error('The terminal scan has no finalized block height.');
  const finalizedHeight = Number(BigInt(number));
  const height = input.throughHeight ?? finalizedHeight;
  if (
    !Number.isSafeInteger(finalizedHeight) ||
    !Number.isSafeInteger(height) ||
    height > finalizedHeight ||
    height < input.beforeSubmit.height ||
    height - input.beforeSubmit.height + 1 > MAX_BLOCKS
  )
    throw new Error('The terminal scan needs a bounded pre-submit chain anchor.');
  if (
    (await rpc('chain_getBlockHash', [input.beforeSubmit.height])) !==
    `0x${input.beforeSubmit.hash}`
  )
    throw new Error('The pre-submit node anchor is no longer canonical.');
  const throughHash = await rpc('chain_getBlockHash', [height]);
  if (typeof throughHash !== 'string' || !NODE_HASH.test(throughHash))
    throw new Error('The terminal scan has no canonical through-block.');
  const blockReply = await boundedJson(request, input.indexerUrl, {
    query: INDEXER_BLOCK,
    variables: { offset: { height } },
  });
  const data = blockReply.data as Record<string, unknown> | undefined;
  const indexed = data?.block as Record<string, unknown> | undefined;
  if (
    blockReply.errors !== undefined ||
    indexed?.hash !== throughHash.slice(2) ||
    indexed.height !== height ||
    typeof indexed.timestamp !== 'number' ||
    !Number.isSafeInteger(indexed.timestamp) ||
    indexed.timestamp <= expiresAt
  )
    throw new Error('The original TTL has no node-canonical finalized indexer bound.');
  return { height, throughHash, timestamp: indexed.timestamp };
}

async function scanBlocks(
  input: ScanRequest,
  rpc: Rpc,
  height: number,
): Promise<number | undefined> {
  const raw = Buffer.from(input.original).toString('hex');
  const deadline = Date.now() + MAX_SCAN_MS;
  for (let at = input.beforeSubmit.height; at <= height; at++) {
    if (Date.now() > deadline)
      throw new Error('The terminal scan exceeded its read-only block deadline.');
    const hash = await rpc('chain_getBlockHash', [at]);
    if (typeof hash !== 'string' || !NODE_HASH.test(hash))
      throw new Error('The terminal scan cannot read every canonical block.');
    const reply = await rpc('chain_getBlock', [hash]);
    const block =
      reply && typeof reply === 'object' && !Array.isArray(reply)
        ? (reply as Record<string, unknown>).block
        : undefined;
    const row =
      block && typeof block === 'object' && !Array.isArray(block)
        ? (block as Record<string, unknown>)
        : undefined;
    const blockHeader = row?.header as Record<string, unknown> | undefined;
    if (
      typeof blockHeader?.number !== 'string' ||
      !BLOCK_NUMBER.test(blockHeader.number) ||
      BigInt(blockHeader.number) !== BigInt(at) ||
      !Array.isArray(row?.extrinsics) ||
      row.extrinsics.some(
        (value) =>
          typeof value !== 'string' ||
          !/^0x(?:[a-f0-9]{2})+$/.test(value) ||
          value.length > MAX_REPLY_BYTES * 2,
      )
    )
      throw new Error('The terminal scan received an incomplete canonical block body.');
    if (row.extrinsics.some((value) => (value as string).slice(2).includes(raw))) {
      return at;
    }
  }
  return undefined;
}

async function indexerOriginalRows(input: ScanRequest, request: typeof fetch) {
  const indexedRows = [];
  for (const identifier of input.leg.identifiers) {
    const body = await boundedJson(request, input.indexerUrl, {
      query: INDEXER_ORIGINAL,
      variables: { offset: { identifier } },
    });
    const originalRows = (body.data as Record<string, unknown> | undefined)?.transactions;
    if (
      body.errors !== undefined ||
      !Array.isArray(originalRows) ||
      originalRows.length > 1 ||
      originalRows.some(
        (row) =>
          !row ||
          typeof row !== 'object' ||
          Array.isArray(row) ||
          (row as Record<string, unknown>).hash !== input.leg.hash,
      )
    )
      throw new Error('The indexer cannot reconcile every original identifier.');
    indexedRows.push(originalRows[0]);
  }
  return indexedRows;
}

/** Read-only evidence. Even confirmed non-inclusion does not release a wallet reservation. */
export async function scanGuaranteedNightDeposit(input: ScanRequest) {
  exactLoopback(input.nodeUrl, false);
  exactLoopback(input.indexerUrl, true);
  const expiresAt = checkedOriginal(input);
  const request = input.request ?? fetch;
  const rpc = nodeReader(request, input.nodeUrl);
  const { height, throughHash, timestamp } = await scanBounds(input, rpc, expiresAt, request);
  const includedHeight = await scanBlocks(input, rpc, height);
  if (
    (await rpc('chain_getBlockHash', [input.beforeSubmit.height])) !==
      `0x${input.beforeSubmit.hash}` ||
    (await rpc('chain_getBlockHash', [height])) !== throughHash
  )
    throw new Error('The terminal scan chain anchor changed while reading.');
  const indexedRows = await indexerOriginalRows(input, request);
  if (includedHeight === undefined && indexedRows.some((row) => row !== undefined))
    throw new Error('The node block scan and indexer original result disagree.');
  if (includedHeight !== undefined && indexedRows.some((row) => row === undefined))
    throw new Error('The node block scan is ahead of the indexed original result.');
  return {
    status: includedHeight === undefined ? ('ABSENT_AFTER_TTL' as const) : ('INCLUDED' as const),
    beforeSubmit: input.beforeSubmit,
    finalized: { height, hash: throughHash.slice(2), timestamp },
    expiresAt: new Date(expiresAt).toISOString(),
    scannedBlocks:
      includedHeight === undefined
        ? height - input.beforeSubmit.height + 1
        : includedHeight - input.beforeSubmit.height + 1,
    ...(includedHeight !== undefined && { includedHeight }),
    indexerOriginalPresent: indexedRows.some((row) => row !== undefined),
    releaseAuthorized: false as const,
  };
}

export type GuaranteedNightDepositScan = Awaited<ReturnType<typeof scanGuaranteedNightDeposit>>;
