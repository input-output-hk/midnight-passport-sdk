import type { BrowserNightDepositEvidence } from './night-send-evidence-journal.js';

const NODE_HASH = /^0x[a-f0-9]{64}$/;
const BLOCK_NUMBER = /^0x[0-9a-f]+$/;
type Anchor = BrowserNightDepositEvidence['beforeSubmit'];

/** Read the exact local finalized head before preparing the recipient deposit. */
export async function captureNightDepositAnchor(
  nodeUrl: string,
  request: typeof fetch = fetch,
): Promise<Anchor> {
  const url = new URL(nodeUrl);
  if (
    url.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  )
    throw new Error('The NIGHT deposit anchor requires the pinned local node.');
  const rpc = async (method: string, params: unknown[] = []) => {
    const response = await request(nodeUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      redirect: 'error',
      signal: AbortSignal.timeout(6_000),
    });
    if (!response.ok) throw new Error('The NIGHT deposit anchor node is unavailable.');
    const source = await response.text();
    if (source.length > 4096) throw new Error('The NIGHT deposit anchor node reply is oversized.');
    const body = JSON.parse(source) as Record<string, unknown>;
    if (body.jsonrpc !== '2.0' || body.id !== 1 || body.error !== undefined)
      throw new Error('The NIGHT deposit anchor node refused the read.');
    return body.result;
  };
  const head = await rpc('chain_getFinalizedHead');
  if (typeof head !== 'string' || !NODE_HASH.test(head))
    throw new Error('The NIGHT deposit anchor has no finalized head.');
  const header = await rpc('chain_getHeader', [head]);
  const number =
    header && typeof header === 'object' && !Array.isArray(header)
      ? (header as Record<string, unknown>).number
      : undefined;
  if (typeof number !== 'string' || !BLOCK_NUMBER.test(number))
    throw new Error('The NIGHT deposit anchor has no finalized height.');
  const height = Number(BigInt(number));
  if (
    !Number.isSafeInteger(height) ||
    height < 0 ||
    (await rpc('chain_getBlockHash', [height])) !== head
  )
    throw new Error('The NIGHT deposit anchor is not canonical.');
  return { height, hash: head.slice(2) };
}
