import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { basename, dirname } from 'node:path';
import { existsSync, lstatSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startDemoOwnerBundle } from './claim-owner-browser-host.mjs';

const readyPrefix = 'PASSPORT_CLAIM_OWNER_READY=';
const stagePrefix = 'PASSPORT_CLAIM_OWNER_STAGE=';

/** Keep the Vite/Rolldown loader separate from the sponsor's native wallet. */
export async function startClaimOwnerProcess(input, context, origin, port) {
  const child = spawn(
    'node',
    ['--experimental-import-meta-resolve', fileURLToPath(import.meta.url), '--child'],
    {
      cwd: new URL('../../apps/passport-dapp/', import.meta.url),
      env: { ...process.env, NODE_OPTIONS: '--no-addons', NAPI_RS_FORCE_WASI: 'error' },
      stdio: ['pipe', 'pipe', 'inherit', 'ipc'],
      detached: true,
    },
  );
  const closed = new Promise((done) =>
    child.once('close', (code, signal) => done({ code, signal })),
  );
  child.stdin.on('error', () => {});
  child.stdin.end(JSON.stringify({ input, context, origin, port }));
  let output = '';
  let stage;
  const cleanupStage = () => {
    if (!stage || !existsSync(stage)) return;
    assert.equal(dirname(stage), dirname(input.modulePath), 'Claim owner stage moved.');
    assert.match(basename(stage), /^demo-owner-[A-Za-z0-9]{6}$/);
    const stat = lstatSync(stage);
    assert.ok(stat.isDirectory() && !stat.isSymbolicLink(), 'Claim owner stage changed.');
    rmSync(stage, { recursive: true });
  };
  let ready;
  try {
    ready = await new Promise((done, reject) => {
      const timer = setTimeout(
        () => reject(new Error('Claim owner bundle did not become ready.')),
        120_000,
      );
      const finish = (error, value) => {
        clearTimeout(timer);
        child.stdout.off('data', onData);
        child.off('exit', onExit);
        child.off('error', onError);
        if (error) reject(error);
        else done(value);
      };
      const onData = (chunk) => {
        try {
          output = (output + chunk.toString()).slice(-4096);
          for (const line of output.split('\n')) {
            if (line.startsWith(stagePrefix)) {
              const selected = line.slice(stagePrefix.length).trim();
              if (stage && stage !== selected) throw new Error('Claim owner stage changed.');
              stage = selected;
              continue;
            }
            if (!line.startsWith(readyPrefix)) continue;
            const value = line.slice(readyPrefix.length).trim();
            const url = new URL(value);
            assert.equal(url.hostname, '127.0.0.1');
            assert.equal(Number(url.port), port);
            finish(undefined, url.origin);
            return;
          }
        } catch (error) {
          finish(error);
        }
      };
      const onExit = () => finish(new Error('Claim owner bundle exited before readiness.'));
      const onError = (error) => finish(error);
      child.stdout.on('data', onData);
      child.once('exit', onExit);
      child.once('error', onError);
    });
  } catch (error) {
    child.kill('SIGKILL');
    const outcome = await Promise.race([
      closed,
      new Promise((done) => setTimeout(() => done(undefined), 5_000)),
    ]);
    if (!outcome)
      throw new Error(
        `Claim owner bundle startup failed and child shutdown is unconfirmed${stage ? `; retain ${stage}` : ''}.`,
        {
          cause: error,
        },
      );
    cleanupStage();
    throw error;
  }
  return {
    origin: ready,
    async close() {
      const disconnected = !child.connected;
      let sendError;
      if (!disconnected) {
        try {
          child.send('stop');
        } catch (error) {
          sendError = error;
        }
      }
      const outcome = await Promise.race([
        closed,
        new Promise((done) => setTimeout(() => done(undefined), 30_000).unref()),
      ]);
      if (!outcome) {
        child.kill('SIGKILL');
        const forced = await Promise.race([
          closed,
          new Promise((done) => setTimeout(() => done(undefined), 5_000)),
        ]);
        if (!forced)
          throw new Error(
            `Claim owner bundle child shutdown is unconfirmed${stage ? `; retain ${stage}` : ''}.`,
          );
        cleanupStage();
        throw new Error('Claim owner bundle did not confirm graceful shutdown.');
      }
      cleanupStage();
      if (sendError && outcome.code !== 0) throw sendError;
      assert.equal(outcome.code, 0, 'Claim owner bundle exited unsuccessfully.');
    },
  };
}

async function childMain() {
  const stop = new Promise((done) => {
    process.on('message', (message) => {
      if (message === 'stop') done(undefined);
    });
    process.once('disconnect', done);
    process.once('SIGINT', done);
    process.once('SIGTERM', done);
  });
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    assert.ok(size <= 64 * 1024, 'Claim owner configuration is too large.');
    chunks.push(chunk);
  }
  const { input, context, origin, port } = JSON.parse(Buffer.concat(chunks).toString());
  const owner = await startDemoOwnerBundle(input, context, origin, port, (stage) =>
    console.log(stagePrefix + stage),
  );
  console.log(readyPrefix + owner.origin);
  await stop;
  await owner.close();
  process.exit(0);
}

if (process.argv[2] === '--child') {
  childMain().catch((error) => {
    console.error('Claim owner bundle failed:', error);
    process.exitCode = 1;
  });
}
