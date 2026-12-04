// Only public, pinned artifacts cross the network. The naming proof preimage
// stays in this browser worker and is never posted to the proof service.
import { check, prove, Zkir } from '@midnightntwrk/zkir-v3';
import manifest from './registry-manifest.json';
import { ownerParams } from './owner-params.mjs';

const circuit = manifest.circuits.create_domain;
const text = (value) => [...value].map((byte) => byte.toString(16).padStart(2, '0')).join('');
const sha256 = async (value) => text(new Uint8Array(await crypto.subtle.digest('SHA-256', value)));

async function pinnedBytes(path, expected) {
  const response = await fetch(path, { mode: 'same-origin', redirect: 'error' });
  if (!response.ok) throw new Error('Public owner proof artifact is unavailable.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  if ((await sha256(bytes)) !== expected)
    throw new Error('Public owner proof artifact differs from its pin.');
  return bytes;
}

let material;
async function keys() {
  material ??= Promise.all([
    pinnedBytes('/owner-artifact/bzkir', circuit.bzkir),
    pinnedBytes('/owner-artifact/prover', circuit.prover),
    pinnedBytes('/owner-artifact/verifier', circuit.verifier),
  ]).then(([ir, proverKey, verifierKey]) => {
    if (Zkir.deserialize(ir).getK() !== ownerParams.k)
      throw new Error('The pinned owner circuit has an unexpected parameter size.');
    return { ir, proverKey, verifierKey };
  });
  return material;
}

let parameters;
function params() {
  parameters ??= pinnedBytes(`/owner-artifact/params/${ownerParams.k}`, ownerParams.sha256);
  return parameters;
}

globalThis.addEventListener('message', async ({ data }) => {
  const { id, op, preimage, location, binding, registryAddress } = data;
  try {
    const expected = `contract:${registryAddress}/create_domain?vk=${circuit.verifier}`;
    if (
      !Number.isSafeInteger(id) ||
      (op !== 'check' && op !== 'prove') ||
      !(preimage instanceof Uint8Array) ||
      !/^[0-9a-f]{64}$/.test(registryAddress) ||
      location !== expected
    )
      throw new Error('Unexpected owner proof request.');
    const provider = {
      lookupKey: (keyLocation) => {
        if (keyLocation !== location) throw new Error('Owner proof circuit changed.');
        return keys();
      },
      getParams: (k) => {
        if (k !== ownerParams.k) throw new Error('Owner proof parameter size changed.');
        return params();
      },
    };
    const value =
      op === 'check' ? await check(preimage, provider) : await prove(preimage, provider, binding);
    globalThis.postMessage({ id, type: 'result', value });
  } catch {
    globalThis.postMessage({ id, type: 'error' });
  }
});

globalThis.postMessage({ type: 'ready' });
