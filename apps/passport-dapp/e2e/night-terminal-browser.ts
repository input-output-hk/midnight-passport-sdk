import assert from 'node:assert/strict';
import type { BrowserContext } from 'playwright-core';

/** Real Chromium IndexedDB and coordinator; chain, name and wallet ports are fixtures. */
export async function assertNightTerminalBrowser(context: BrowserContext, origin: string) {
  const page = await context.newPage();
  try {
    await page.goto(origin);
    const result = await page.evaluate(async () => {
      const moduleUrl = '/e2e/night-terminal-browser-fixture.ts';
      const { runTerminalBrowserFixture } = (await import(
        moduleUrl
      )) as typeof import('./night-terminal-browser-fixture.js');
      return runTerminalBrowserFixture();
    });
    assert.deepEqual(result, {
      phase: 'completed',
      withdrawal: '1'.repeat(64),
      old: '3'.repeat(64),
      replacement: '5'.repeat(64),
      reviews: 1,
      preparations: 1,
      dispatches: 1,
      scans: 2,
      requestId: 'a1234567-a123-4123-8123-a123456789ab',
    });
    await page.reload();
    const archived = await page.evaluate(async (requestId) => {
      const moduleUrl = '/e2e/night-terminal-browser-fixture.ts';
      const { readTerminalBrowserArchive } = (await import(
        moduleUrl
      )) as typeof import('./night-terminal-browser-fixture.js');
      return readTerminalBrowserArchive(requestId);
    }, result.requestId);
    assert.deepEqual(archived, {
      active: false,
      deposit: '5'.repeat(64),
      old: '3'.repeat(64),
      sealedOld: 17,
    });
  } finally {
    await page.close();
  }
}
