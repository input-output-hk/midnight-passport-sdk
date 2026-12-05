import assert from 'node:assert/strict';
import type { BrowserContext } from 'playwright-core';

interface RaceArgs {
  bindingId: string;
  manifestSha256: string;
  registryAddress?: string;
}

async function createRace({ bindingId, manifestSha256, registryAddress }: RaceArgs) {
  const journalUrl = '/src/midnames/night-send-journal.ts';
  const { openBrowserNightSendJournal } = (await import(
    journalUrl
  )) as typeof import('../src/midnames/night-send-journal.js');
  const scope = {
    networkId: 'undeployed' as const,
    source: '36'.repeat(32),
    credentialId: '03'.repeat(32),
    bindingId: bindingId as 'acc-s3r1.1-zkir036',
    manifestSha256,
  };
  const intent = {
    requestId: '32345678-1234-1234-1234-123456789abc',
    networkId: 'undeployed' as const,
    source: scope.source,
    bridge: '56'.repeat(32),
    target: '78'.repeat(32),
    asset: 'NIGHT' as const,
    amount: '4',
    name: 'race.night',
    providerId: `midnames:${registryAddress}`,
    namespace: 'night' as const,
    recipientBindingId: bindingId as 'acc-s3r1.1-zkir036',
    operations: ['withdraw_unshielded_with_jubjub', 'deposit_unshielded'] as const,
  };
  const withdrawal = { hash: '10'.repeat(32), identifiers: ['00' + '11'.repeat(32)] };
  const failed = { hash: '12'.repeat(32), identifiers: ['01' + '13'.repeat(32)] };
  const journal = await openBrowserNightSendJournal(indexedDB, scope);
  try {
    await journal.createIntent(intent);
    await journal.fenceLeg('withdraw', withdrawal);
    await journal.fenceLeg('deposit', failed);
    return await journal.approveFailedDepositRepair(
      intent,
      withdrawal,
      failed,
      intent,
      async () => true,
    );
  } finally {
    journal.close();
  }
}

async function approveCompetitor({ bindingId, manifestSha256 }: RaceArgs) {
  const journalUrl = '/src/midnames/night-send-journal.ts';
  const { openBrowserNightSendJournal } = (await import(
    journalUrl
  )) as typeof import('../src/midnames/night-send-journal.js');
  const scope = {
    networkId: 'undeployed' as const,
    source: '36'.repeat(32),
    credentialId: '03'.repeat(32),
    bindingId: bindingId as 'acc-s3r1.1-zkir036',
    manifestSha256,
  };
  const journal = await openBrowserNightSendJournal(indexedDB, scope);
  try {
    const row = await journal.readActive();
    if (!row?.withdrawal || !row.deposit) throw Error('Missing race original.');
    return await journal.approveFailedDepositRepair(
      row.intent,
      row.withdrawal,
      row.deposit,
      row.intent,
      async () => true,
    );
  } finally {
    journal.close();
  }
}

async function observeLosing(args: RaceArgs & { firstReview: string }) {
  const fenceUrl = '/src/wallet/night-deposit-fence.ts';
  const { supersededUnfencedNightDeposit, exactFencedNightDeposit } = (await import(
    fenceUrl
  )) as typeof import('../src/wallet/night-deposit-fence.js');
  const scope = {
    networkId: 'undeployed' as const,
    source: '36'.repeat(32),
    credentialId: '03'.repeat(32),
    bindingId: args.bindingId as 'acc-s3r1.1-zkir036',
    manifestSha256: args.manifestSha256,
  };
  const original = { hash: '89'.repeat(32), identifiers: ['01' + 'ab'.repeat(32)] };
  const output = {
    transactionHash: '10'.repeat(32),
    intentHash: '34'.repeat(32),
    outputNo: 0,
    owner: '56'.repeat(32),
    type: '00'.repeat(32),
    value: 4n,
  };
  const target = '78'.repeat(32);
  return {
    superseded: await supersededUnfencedNightDeposit(
      scope,
      original,
      output,
      target,
      args.firstReview,
      indexedDB,
    ),
    fenced: await exactFencedNightDeposit(scope, original, output, target, indexedDB),
  };
}

async function fenceCompetitor(args: RaceArgs & { competingReview: string }) {
  const journalUrl = '/src/midnames/night-send-journal.ts';
  const { openBrowserNightSendJournal } = (await import(
    journalUrl
  )) as typeof import('../src/midnames/night-send-journal.js');
  const scope = {
    networkId: 'undeployed' as const,
    source: '36'.repeat(32),
    credentialId: '03'.repeat(32),
    bindingId: args.bindingId as 'acc-s3r1.1-zkir036',
    manifestSha256: args.manifestSha256,
  };
  const journal = await openBrowserNightSendJournal(indexedDB, scope);
  try {
    const row = await journal.readActive();
    if (!row?.withdrawal || !row.deposit) throw Error('Missing race original.');
    await journal.fenceFailedDepositRepair(
      row.intent,
      row.withdrawal,
      row.deposit,
      { hash: '45'.repeat(32), identifiers: ['01' + '67'.repeat(32)] },
      args.competingReview,
      async () => true,
    );
    const committed = await journal.readActive();
    return {
      withdrawalHash: committed?.withdrawal?.hash,
      depositHash: committed?.deposit?.hash,
      pendingReview: committed?.pendingFailedDepositRepair?.reviewId ?? null,
      historyReview: committed?.failedDepositRepairs?.at(-1)?.reviewId,
      historyReplacement: committed?.failedDepositRepairs?.at(-1)?.replacementDeposit.hash,
    };
  } finally {
    journal.close();
  }
}

async function rejectLosingFence(args: RaceArgs & { firstReview: string }) {
  const journalUrl = '/src/midnames/night-send-journal.ts';
  const { openBrowserNightSendJournal } = (await import(
    journalUrl
  )) as typeof import('../src/midnames/night-send-journal.js');
  const scope = {
    networkId: 'undeployed' as const,
    source: '36'.repeat(32),
    credentialId: '03'.repeat(32),
    bindingId: args.bindingId as 'acc-s3r1.1-zkir036',
    manifestSha256: args.manifestSha256,
  };
  const journal = await openBrowserNightSendJournal(indexedDB, scope);
  try {
    const row = await journal.readActive();
    if (!row?.withdrawal || !row.deposit) throw Error('Missing race original.');
    try {
      await journal.fenceFailedDepositRepair(
        row.intent,
        row.withdrawal,
        row.deposit,
        { hash: '89'.repeat(32), identifiers: ['01' + 'ab'.repeat(32)] },
        args.firstReview,
        async () => true,
      );
      return false;
    } catch (error) {
      if (
        !(error instanceof Error) ||
        !/repair fence changed or was already used/.test(error.message)
      )
        throw error;
      return true;
    }
  } finally {
    journal.close();
  }
}

/** Real same-origin IndexedDB transactions across two Chromium tabs; no value is dispatched. */
export async function assertNightRepairRace(
  context: BrowserContext,
  origin: string,
  bindingId: string,
  manifestSha256: string,
  registryAddress: string,
) {
  const first = await context.newPage();
  const second = await context.newPage();
  try {
    await Promise.all([first.goto(origin), second.goto(origin)]);
    const args = { bindingId, manifestSha256, registryAddress };
    const candidateBinding = bindingId === 'acc-s3r1.1-zkir036';
    const firstReview = await first.evaluate(createRace, args);
    const firstWallet = candidateBinding
      ? await first.evaluate(
          async ({ bindingId, manifestSha256, reviewId }) => {
            const walletUrl = '/e2e/night-repair-wallet-browser.ts';
            const fixture = (await import(
              walletUrl
            )) as typeof import('./night-repair-wallet-browser.js');
            return fixture.prepareBrowserRepairWallet({
              bindingId,
              manifestSha256,
              reviewId,
              role: 'loser',
            });
          },
          { ...args, reviewId: firstReview },
        )
      : undefined;
    if (candidateBinding)
      assert.deepEqual(firstWallet, {
        hash: '89'.repeat(32),
        identifiers: ['01' + 'ab'.repeat(32)],
      });
    const competingReview = await second.evaluate(approveCompetitor, args);
    assert.notEqual(firstReview, competingReview);
    const secondWallet = candidateBinding
      ? await second.evaluate(
          async ({ bindingId, manifestSha256, reviewId }) => {
            const walletUrl = '/e2e/night-repair-wallet-browser.ts';
            const fixture = (await import(
              walletUrl
            )) as typeof import('./night-repair-wallet-browser.js');
            return fixture.prepareBrowserRepairWallet({
              bindingId,
              manifestSha256,
              reviewId,
              role: 'winner',
            });
          },
          { ...args, reviewId: competingReview },
        )
      : undefined;
    if (candidateBinding)
      assert.deepEqual(secondWallet, {
        hash: '45'.repeat(32),
        identifiers: ['01' + '67'.repeat(32)],
      });
    const observe = () => first.evaluate(observeLosing, { ...args, firstReview });
    assert.deepEqual(await observe(), { superseded: true, fenced: false });
    assert.equal(await first.evaluate(rejectLosingFence, { ...args, firstReview }), true);
    const committed = await second.evaluate(fenceCompetitor, { ...args, competingReview });
    assert.deepEqual(committed, {
      withdrawalHash: '10'.repeat(32),
      depositHash: '45'.repeat(32),
      pendingReview: null,
      historyReview: competingReview,
      historyReplacement: '45'.repeat(32),
    });
    assert.deepEqual(await observe(), { superseded: true, fenced: false });
    if (candidateBinding) {
      assert.ok(firstWallet && secondWallet);
      const released = await first.evaluate(async (reviewId) => {
        const walletUrl = '/e2e/night-repair-wallet-browser.ts';
        const fixture = (await import(
          walletUrl
        )) as typeof import('./night-repair-wallet-browser.js');
        return fixture.releaseBrowserRepairWallet(reviewId);
      }, firstReview);
      assert.equal(released, true);
      assert.equal(
        await first.evaluate(async () => {
          const walletUrl = '/e2e/night-repair-wallet-browser.ts';
          const fixture = (await import(
            walletUrl
          )) as typeof import('./night-repair-wallet-browser.js');
          try {
            await fixture.submitBrowserRepairWallet();
            return false;
          } catch (error) {
            if (!(error instanceof Error) || !/fenced original/.test(error.message)) throw error;
            return true;
          }
        }),
        true,
      );
      assert.deepEqual(
        await first.evaluate(async (reviewId) => {
          const walletUrl = '/e2e/night-repair-wallet-browser.ts';
          const fixture = (await import(
            walletUrl
          )) as typeof import('./night-repair-wallet-browser.js');
          const next = await fixture.prepareAgainAfterRelease(reviewId);
          return { next, counts: fixture.browserRepairWalletCounts() };
        }, competingReview),
        {
          next: firstWallet,
          counts: { reverts: 1, dispatches: 0 },
        },
      );
      assert.equal(
        await second.evaluate(async () => {
          const walletUrl = '/e2e/night-repair-wallet-browser.ts';
          const fixture = (await import(
            walletUrl
          )) as typeof import('./night-repair-wallet-browser.js');
          return fixture.submitBrowserRepairWallet();
        }),
        secondWallet.identifiers[0],
      );
      assert.equal(
        await second.evaluate(async () => {
          const walletUrl = '/e2e/night-repair-wallet-browser.ts';
          const fixture = (await import(
            walletUrl
          )) as typeof import('./night-repair-wallet-browser.js');
          try {
            await fixture.submitBrowserRepairWallet();
            return false;
          } catch (error) {
            if (!(error instanceof Error) || !/fenced original/.test(error.message)) throw error;
            return true;
          }
        }),
        true,
      );
      assert.deepEqual(
        await second.evaluate(async () => {
          const walletUrl = '/e2e/night-repair-wallet-browser.ts';
          const fixture = (await import(
            walletUrl
          )) as typeof import('./night-repair-wallet-browser.js');
          return fixture.browserRepairWalletCounts();
        }),
        { reverts: 0, dispatches: 1 },
      );
    }
  } finally {
    await Promise.all([first.close(), second.close()]);
  }
}
