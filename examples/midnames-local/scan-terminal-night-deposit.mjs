// Read-only exact-original diagnostic. A result never authorizes wallet release or retry.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanGuaranteedNightDeposit } from '../../apps/passport-dapp/src/midnames/night-terminal-scan.ts';

const [rawFile, identityFile, target, anchorFile, throughText, outputFile] = process.argv.slice(2);
const privateFile = (path, label) => {
  assert.ok(path && isAbsolute(path) && resolve(path) === path, `Pass an absolute ${label} path.`);
  const stat = statSync(path);
  assert.ok(stat.isFile() && (stat.mode & 0o077) === 0, `${label} must be a private regular file.`);
  return readFileSync(path);
};
assert.ok(process.env.IN_NIX_SHELL, 'Use the pinned Nix toolchain.');
assert.ok(rawFile && identityFile && anchorFile && outputFile);
assert.match(target ?? '', /^[a-f0-9]{64}$/, 'Pass the originally reviewed ACC.');
assert.match(throughText ?? '', /^(?:0|[1-9][0-9]*)$/, 'Pass a finalized through-height.');
assert.ok(
  isAbsolute(outputFile) && resolve(outputFile) === outputFile && !existsSync(outputFile),
  'Pass a fresh absolute receipt path.',
);
assert.equal(statSync(dirname(outputFile)).mode & 0o077, 0, 'Receipt directory must be private.');
assert.ok(statSync(rawFile).size <= 4 * 1024 * 1024, 'Original is too large.');
const original = privateFile(rawFile, 'raw original');
const leg = JSON.parse(privateFile(identityFile, 'identity').toString('utf8'));
const beforeSubmit = JSON.parse(privateFile(anchorFile, 'pre-submit anchor').toString('utf8'));
const nodeUrl = process.env.MN_NODE_URL;
const indexerUrl = process.env.MN_INDEXER_URL;
assert.ok(nodeUrl && indexerUrl, 'Set explicit local MN_NODE_URL and MN_INDEXER_URL.');
const result = await scanGuaranteedNightDeposit({
  original,
  leg,
  target,
  beforeSubmit,
  throughHeight: Number(throughText),
  nodeUrl,
  indexerUrl,
});
const root = fileURLToPath(new URL('../..', import.meta.url));
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const receipt = {
  schemaVersion: 1,
  kind: 'exact-guaranteed-night-terminal-scan',
  observedAt: new Date().toISOString(),
  sourceHead: git('rev-parse', 'HEAD'),
  sourceDirty: git('status', '--porcelain') !== '',
  originalHash: leg.hash,
  target,
  result,
  limits:
    'Read-only local node/indexer evidence. The caller must independently prove pre-submit anchor provenance, saved bridge output, unspent wallet state and a durable sender fence. This receipt never authorizes wallet release, repair or retry.',
};
writeFileSync(outputFile, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
console.log(JSON.stringify({ status: result.status, scannedBlocks: result.scannedBlocks }));
