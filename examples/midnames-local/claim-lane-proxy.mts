import {
  createServer,
  request as httpRequest,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import { claimPrepareLimit } from './claim-preparation.mts';
import { openClaimDispatch } from './claim-dispatch.mts';
import { createClaimLaneRouting, type ClaimLane } from './claim-lane-routing.mts';
import { ClaimRegistryTurnBusy, createClaimRegistryTurn } from './claim-registry-turn.mts';
import { claimQuote } from '../../apps/passport-dapp/src/midnames/claim-quote.ts';
import {
  claimAdmissionPath,
  claimPreparePath,
  claimQuotePath,
  claimStatusPath,
} from '../../apps/passport-dapp/src/midnames/claim-preparation-transport.ts';
import { claimDispatchPath } from '../../apps/passport-dapp/src/midnames/claim-dispatch.ts';

const origin = 'http://localhost:5173';
const ownerProofLimit = 64 * 1024 * 1024;
const claimPath = /^\/v1\/midnames\/claim\/[a-z-]+$/;
const ownerPath = /^\/(?:owner-claim|owner-artifact|owner-proof)\/[a-zA-Z0-9/._-]+$/;

async function body(request: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    if (!Buffer.isBuffer(chunk)) throw new Error('Invalid claim lane request.');
    length += chunk.length;
    if (length > limit) throw new Error('Claim lane request is too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function send(response: ServerResponse, status: number) {
  response.writeHead(status, { 'cache-control': 'no-store' }).end();
}

/** Local-only same-origin proxy; browser cookies never reach either sponsor wallet. */
export function createClaimLaneProxy(
  directory: string,
  registryAddress: string,
  lanes: readonly ClaimLane[],
) {
  const routing = createClaimLaneRouting(directory, registryAddress, lanes);
  const registryTurn = createClaimRegistryTurn(directory, registryAddress, lanes);
  const settleCompletedLanes = async () => {
    for (const lane of lanes) {
      if (!lane.journalDirectory) continue;
      const journal = openClaimDispatch(lane.journalDirectory);
      const receipt = journal.preparedReceipt();
      if (!receipt || !journal.hasFence(receipt)) continue;
      const payload = Buffer.from(JSON.stringify(receipt));
      let status = 503;
      try {
        status = await new Promise<number>((resolve, reject) => {
          const request = httpRequest(
            {
              hostname: '127.0.0.1',
              port: lane.sponsorPort,
              method: 'POST',
              path: claimStatusPath,
              headers: {
                host: 'localhost:5173',
                origin,
                'content-type': 'application/json',
                'content-length': String(payload.length),
              },
            },
            (response) => {
              response.resume();
              response.once('end', () => resolve(response.statusCode ?? 503));
            },
          );
          request.setTimeout(30_000, () => request.destroy(new Error('Claim status timed out.')));
          request.once('error', reject);
          request.end(payload);
        });
      } catch {
        // A missing sponsor leaves its assignment occupied; another lane may settle.
      }
      if (status === 200) routing.retireCompleted(receipt);
    }
  };
  return createServer((incoming, outgoing) => {
    void (async () => {
      if (
        incoming.headers.host !== 'localhost:5173' ||
        (incoming.headers.origin !== origin && incoming.method === 'POST')
      ) {
        send(outgoing, 403);
        return;
      }
      const path = incoming.url;
      if (!path || path.includes('?') || path.includes('#')) {
        send(outgoing, 404);
        return;
      }
      const isClaim = incoming.method === 'POST' && claimPath.test(path);
      const isOwner =
        ownerPath.test(path) &&
        (incoming.method === 'GET' ||
          (incoming.method === 'POST' && path.startsWith('/owner-proof/')));
      if (!isClaim && !isOwner) {
        send(outgoing, 404);
        return;
      }
      let payload: Buffer | undefined;
      let claimInput: unknown;
      let routed: ReturnType<typeof routing.route> | { lane: ClaimLane };
      try {
        if (isClaim) {
          if (incoming.headers['content-type'] !== 'application/json')
            throw new Error('Invalid claim content type.');
          payload = await body(
            incoming,
            path === '/v1/midnames/claim/prepare' ? claimPrepareLimit : 8192,
          );
          const input = JSON.parse(payload.toString('utf8'));
          claimInput = input;
          try {
            routed = routing.route(path, input, incoming.headers.cookie);
          } catch (error) {
            if (
              path !== claimQuotePath ||
              !(error instanceof Error) ||
              error.message !== 'No independent claim sponsor is available.'
            )
              throw error;
            routing.retireArchivedCompleted();
            try {
              routed = routing.route(path, input, incoming.headers.cookie);
            } catch (recheckError) {
              if (
                !(recheckError instanceof Error) ||
                recheckError.message !== 'No independent claim sponsor is available.'
              )
                throw recheckError;
              await settleCompletedLanes();
              routed = routing.route(path, input, incoming.headers.cookie);
            }
          }
        } else {
          if (incoming.method === 'POST') {
            const length = Number(incoming.headers['content-length']);
            if (!Number.isSafeInteger(length) || length < 1 || length > ownerProofLimit)
              throw new Error('Invalid owner proof length.');
            payload = await body(incoming, ownerProofLimit);
            if (payload.length !== length) throw new Error('Owner proof length changed.');
          }
          routed = { lane: routing.owner(incoming.headers.cookie) };
          if (path === '/owner-claim/context' || path === '/owner-proof/prove')
            registryTurn.assertOwner(routed.lane);
        }
      } catch (error) {
        if (
          error instanceof Error &&
          (error.message === 'No independent claim sponsor is available.' ||
            error.message === 'Claim lane cookie is missing for this account.')
        ) {
          outgoing
            .writeHead(423, { 'cache-control': 'no-store', 'content-type': 'application/json' })
            .end(
              JSON.stringify({
                code:
                  error.message === 'No independent claim sponsor is available.'
                    ? 'ClaimLaneCapacity'
                    : 'ClaimLaneCookieMissing',
              }),
            );
        } else send(outgoing, 403);
        return;
      }
      const provisional =
        'completeQuote' in routed && routed.completeQuote && routed.cancelQuote
          ? { completeQuote: routed.completeQuote, cancelQuote: routed.cancelQuote }
          : undefined;
      if ('release' in routed && routed.release) outgoing.once('close', routed.release);
      if (path === claimAdmissionPath) {
        try {
          await registryTurn.admit(
            claimQuote((claimInput as { quote: unknown }).quote),
            routed.lane,
          );
        } catch (error) {
          if (error instanceof ClaimRegistryTurnBusy) {
            await settleCompletedLanes();
            registryTurn.settle();
            try {
              await registryTurn.admit(
                claimQuote((claimInput as { quote: unknown }).quote),
                routed.lane,
              );
            } catch (again) {
              if (again instanceof ClaimRegistryTurnBusy) {
                outgoing
                  .writeHead(423, {
                    'cache-control': 'no-store',
                    'content-type': 'application/json',
                  })
                  .end('{"code":"RegistryTurnBusy"}');
                return;
              }
              throw again;
            }
          } else {
            send(outgoing, 412);
            return;
          }
        }
        outgoing
          .writeHead(200, { 'cache-control': 'no-store', 'content-type': 'application/json' })
          .end('{"status":"admitted"}');
        return;
      }
      if (path === claimPreparePath || path === claimDispatchPath) {
        try {
          if (path === claimPreparePath)
            await registryTurn.assertPrepare((claimInput as { quote: unknown }).quote, routed.lane);
          else outgoing.once('close', registryTurn.beginDispatch(claimInput, routed.lane));
        } catch {
          send(outgoing, 412);
          return;
        }
      }
      outgoing.setHeader('cache-control', 'no-store');
      const upstream = httpRequest(
        {
          hostname: '127.0.0.1',
          port: isClaim ? routed.lane.sponsorPort : routed.lane.ownerPort,
          method: incoming.method,
          path,
          headers: {
            host: 'localhost:5173',
            ...(incoming.method === 'POST' && { origin }),
            ...(incoming.headers['content-type'] && {
              'content-type': incoming.headers['content-type'],
            }),
            ...(payload && { 'content-length': String(payload.length) }),
          },
        },
        (response) => {
          if (provisional) {
            if (response.statusCode !== 200) {
              provisional.cancelQuote();
            } else {
              void (async () => {
                const bytes = await body(response, 8192);
                if (outgoing.destroyed) {
                  provisional.cancelQuote();
                  return;
                }
                const cookie = provisional.completeQuote(JSON.parse(bytes.toString('utf8')));
                outgoing.setHeader('set-cookie', cookie);
                outgoing.setHeader('content-type', 'application/json');
                outgoing.writeHead(200).end(bytes);
              })().catch(() => {
                provisional.cancelQuote();
                if (!outgoing.headersSent) send(outgoing, 502);
                else outgoing.destroy();
              });
              return;
            }
          }
          if (response.headers['content-type'])
            outgoing.setHeader('content-type', response.headers['content-type']);
          outgoing.writeHead(response.statusCode ?? 502);
          response.pipe(outgoing);
        },
      );
      upstream.on('error', () => {
        provisional?.cancelQuote();
        if (!outgoing.headersSent) send(outgoing, 503);
        else outgoing.destroy();
      });
      if (provisional)
        outgoing.on('close', () => {
          if (!outgoing.writableEnded) {
            provisional.cancelQuote();
            upstream.destroy();
          }
        });
      if (payload) upstream.end(payload);
      else upstream.end();
    })().catch(() => {
      if (!outgoing.headersSent) send(outgoing, 503);
      else outgoing.destroy();
    });
  });
}
