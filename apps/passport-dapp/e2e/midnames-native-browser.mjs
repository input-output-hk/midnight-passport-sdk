// Keep a native run's browser engine tied to its durable profile directory.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright-core';

const CHROME =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ??
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

export function nativeBrowserEngines(registration) {
  const engines = registration.browserEngines ?? ['chromium', 'chromium'];
  assert.ok(
    Array.isArray(engines) && engines.length === 2,
    'A native run needs two recorded browser profiles.',
  );
  assert.equal(engines[0], 'chromium', 'The sender profile must use Chromium.');
  assert.ok(
    engines[1] === 'chromium' || engines[1] === 'webkit',
    'The recipient profile uses an unsupported browser engine.',
  );
  return Object.freeze([...engines]);
}

export async function openNativeBrowserProfile(root, index, engines) {
  assert.ok(index === 0 || index === 1);
  const engine = nativeBrowserEngines({ browserEngines: engines })[index];
  const profile = join(root, `${engine === 'webkit' ? 'webkit' : 'chrome'}-${index + 1}`);
  return (engine === 'webkit' ? webkit : chromium).launchPersistentContext(profile, {
    ...(engine === 'chromium' && { executablePath: CHROME }),
    headless: true,
  });
}
