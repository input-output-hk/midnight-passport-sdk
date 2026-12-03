#!/usr/bin/env node
// Started and stopped only by the repo-owned local demo launcher.
import assert from 'node:assert/strict';
import { createClaimLaneProxy } from './claim-lane-proxy.mts';

const [directory, registryAddress] = process.argv.slice(2);
assert.ok(process.env.IN_NIX_SHELL && process.env.COMPACT_DIRECTORY);
assert.ok(directory && registryAddress);
const server = createClaimLaneProxy(directory, registryAddress, [
  { id: 'claim-lane-1', sponsorPort: 15189, ownerPort: 15190 },
  { id: 'claim-lane-2', sponsorPort: 15191, ownerPort: 15192 },
]);
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(15193, '127.0.0.1', resolve);
});
console.log('PASSPORT_MIDNAMES_CLAIM_LANE_PROXY_PORT=15193');
const stop = new AbortController();
process.once('SIGINT', () => stop.abort());
process.once('SIGTERM', () => stop.abort());
await new Promise((resolve) => stop.signal.addEventListener('abort', resolve, { once: true }));
await new Promise((resolve, reject) =>
  server.close((error) => (error ? reject(error) : resolve())),
);
