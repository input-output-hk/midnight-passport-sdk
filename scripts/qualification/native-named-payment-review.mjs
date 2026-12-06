import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

/** @typedef {import('../../apps/passport-dapp/node_modules/playwright-core/index.d.ts').Page} NativePage */
/** @typedef {{type:()=>string,message:()=>string,accept:()=>Promise<unknown>,dismiss:()=>Promise<unknown>}} NativeDialog */
/** @typedef {{purpose:'derive-keys',attempt:1,title:string,details:string}} NativeCeremonyStep */
/** @typedef {{name:string,networkId:string,sourceBindingId:string,recipientBindingId:string,candidateManifestSha256?:string,registry:string,source:string,target:string,bridge:string,recipientAddress:string,amount:string,freshBalance:string,operations:readonly string[],requestId:string,flowId:string,authorization:string}} NativeNamedPaymentRoute */
/** @typedef {NativeNamedPaymentRoute & {ceremonies:readonly NativeCeremonyStep[]}} NativeNamedPaymentSnapshot */
/** @typedef {{title:string,details:string,purpose:string,attempt:number,rpId:string,flowId:string,ceremonyId:string,continueEnabled:boolean}} NativeCeremonyView */
/** @typedef {{type:'confirm',requestId:string,messageSha256:string}|{type:'ceremony',purpose:string,attempt:number}} ReviewObservation */

const { MidnightBech32m, UnshieldedAddress } = await import(
  new URL(
    '../../apps/passport-dapp/node_modules/@midnightntwrk/wallet-sdk-address-format/dist/index.js',
    import.meta.url,
  ).href
);

const ADDRESS = /^[a-f0-9]{64}$/;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const AMOUNT = /^[1-9][0-9]*$/;
const OPERATIONS = ['withdraw_unshielded_with_jubjub', 'deposit_unshielded'];
const ENDING =
  'The ACC signs withdrawal to the bridge. This app checks the named destination and deposits that exact output into the recipient ACC. The two legs can finish at different times.';

/** @param {string} networkId @param {string} bridge */
export function namedPaymentBridgeAddress(networkId, bridge) {
  return MidnightBech32m.encode(
    networkId,
    new UnshieldedAddress(Buffer.from(bridge, 'hex')),
  ).asString();
}

/** Fail before a value-bearing click if its expected route was not captured. */
/** @param {NativeNamedPaymentSnapshot} input */
export function namedPaymentSnapshot(input) {
  const required = [
    'name',
    'networkId',
    'sourceBindingId',
    'recipientBindingId',
    'registry',
    'source',
    'target',
    'bridge',
    'recipientAddress',
    'amount',
    'freshBalance',
    'operations',
    'requestId',
    'flowId',
    'authorization',
    'ceremonies',
  ];
  const keys = Object.keys(input).sort();
  const allowed = [...required, 'candidateManifestSha256'].sort();
  assert.ok(
    required.every((key) => keys.includes(key)),
    'Incomplete named-payment snapshot.',
  );
  assert.ok(
    keys.every((key) => allowed.includes(key)),
    'Unexpected named-payment snapshot field.',
  );
  assert.match(input.name, /^(?:[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?\.)+night$/);
  assert.ok(input.name.length <= 256);
  assert.equal(input.networkId, 'undeployed');
  for (const value of [input.registry, input.source, input.target, input.bridge])
    assert.match(value, ADDRESS);
  assert.notEqual(input.source, input.target);
  assert.match(input.requestId, UUID);
  assert.match(input.flowId, UUID);
  assert.notEqual(input.requestId, input.flowId);
  assert.match(input.amount, AMOUNT);
  assert.match(input.freshBalance, AMOUNT);
  assert.ok(BigInt(input.freshBalance) >= BigInt(input.amount));
  assert.equal(input.recipientAddress, namedPaymentBridgeAddress(input.networkId, input.bridge));
  assert.ok(/^acc-s3r1\.1(?:-zkir036)?$/.test(input.sourceBindingId));
  assert.ok(/^acc-s3r1\.1(?:-zkir036)?$/.test(input.recipientBindingId));
  if (input.candidateManifestSha256 !== undefined)
    assert.match(input.candidateManifestSha256, ADDRESS);
  assert.deepEqual(input.operations, OPERATIONS);
  assert.ok(
    ['JubJub owner', 'JubJub owner after fresh passkey approval'].includes(input.authorization),
  );
  assert.ok(Array.isArray(input.ceremonies) && input.ceremonies.length === 1);
  for (const step of input.ceremonies) {
    assert.deepEqual(Object.keys(step).sort(), ['attempt', 'details', 'purpose', 'title']);
    assert.equal(step.purpose, 'derive-keys');
    assert.equal(step.attempt, 1);
    assert.equal(step.title, 'Passkey request 1 · Send NIGHT by name');
    assert.equal(step.details, expectedNamedPaymentCeremony(input));
  }
  return Object.freeze({
    ...input,
    operations: Object.freeze([...input.operations]),
    ceremonies: Object.freeze(input.ceremonies.map((step) => Object.freeze({ ...step }))),
  });
}

/** Exact string comparison intentionally fails closed if the page's review changes. */
/** @param {NativeNamedPaymentRoute} snapshot */
export function expectedNamedPaymentReview(snapshot) {
  const sourceBinding =
    snapshot.sourceBindingId +
    (snapshot.candidateManifestSha256
      ? ` (local candidate ${snapshot.candidateManifestSha256})`
      : '');
  return `Send NIGHT to a Passport name?\n\nName: ${snapshot.name}\nNetwork: ${snapshot.networkId}\nSource binding: ${sourceBinding}\nRecipient binding: ${snapshot.recipientBindingId}\nRegistry: ${snapshot.registry}\nSource Passport ACC: ${snapshot.source}\nRecipient Passport ACC: ${snapshot.target}\nDevice wallet bridge: ${snapshot.bridge}\nAmount: ${snapshot.amount} NIGHT smallest units\nFresh source balance: ${snapshot.freshBalance} NIGHT smallest units\nOperations: ${snapshot.operations.join(' → ')}\nRequest: ${snapshot.requestId}\n\n${ENDING}`;
}

/** @param {NativeNamedPaymentRoute} snapshot */
export function expectedNamedPaymentCeremony(snapshot) {
  const localCandidate = snapshot.candidateManifestSha256
    ? `Local candidate binding: ${snapshot.candidateManifestSha256}\n`
    : '';
  return (
    `Withdraw from Passport account?\n\nNetwork: ${snapshot.networkId}\nBinding: ${snapshot.sourceBindingId}\nACC: ${snapshot.source}\nAuthorization: ${snapshot.authorization}\n` +
    `Asset: ${'00'.repeat(32)}\nAmount: ${snapshot.amount} smallest units\n` +
    `Recipient: ${snapshot.recipientAddress}\nRecipient bytes: ${snapshot.bridge}\n` +
    `Observed balance: ${snapshot.freshBalance} smallest units\n\n` +
    `Named NIGHT payment: ${snapshot.name}\nRegistry: ${snapshot.registry}\n` +
    `Recipient Passport ACC: ${snapshot.target}\nRecipient binding: ${snapshot.recipientBindingId}\n` +
    `Operations: ${snapshot.operations.join(' → ')}\nRequest: ${snapshot.requestId}\n` +
    localCandidate +
    'The ACC signs the withdrawal to the bridge. This app checks the name and recipient ACC before dispatch.\n\n' +
    'Unlock this account’s local keys with the passkey (PRF).\n\n' +
    'Continue opens your passkey provider. Cancel stops the remaining steps; submitted transactions may still complete.'
  );
}

/** Plan both UUID calls before the click; an unexpected extra call makes the review fail closed. */
/** @param {NativePage} page @param {Pick<NativeNamedPaymentRoute,'flowId'|'requestId'>} snapshot */
export async function planNativeNamedPaymentIds(page, snapshot) {
  assert.match(snapshot.flowId, UUID);
  assert.match(snapshot.requestId, UUID);
  await page.evaluate(
    ({ flowId, requestId }) => {
      const original = crypto.randomUUID.bind(crypto);
      const previous = Object.getOwnPropertyDescriptor(crypto, 'randomUUID');
      const planned = [flowId, requestId];
      let used = 0;
      Object.defineProperty(crypto, 'randomUUID', {
        configurable: true,
        value() {
          const next = planned[used++];
          if (used === planned.length) {
            if (previous) Object.defineProperty(crypto, 'randomUUID', previous);
            else Reflect.deleteProperty(crypto, 'randomUUID');
          }
          return next ?? original();
        },
      });
    },
    { flowId: snapshot.flowId, requestId: snapshot.requestId },
  );
}

/** Capture only the displayed ceremony and its routing metadata. */
/** @param {NativePage} page @returns {Promise<NativeCeremonyView>} */
export async function visibleNamedPaymentCeremony(page) {
  return page.locator('#ceremony-dialog').evaluate((dialog) => {
    const doc = dialog.ownerDocument;
    const button = doc.getElementById('ceremony-continue');
    return {
      title: doc.getElementById('ceremony-title')?.textContent ?? '',
      details: doc.getElementById('ceremony-details')?.textContent ?? '',
      purpose: dialog.getAttribute('data-purpose') ?? '',
      attempt: Number(dialog.getAttribute('data-attempt')),
      rpId: dialog.getAttribute('data-rp-id') ?? '',
      flowId: dialog.getAttribute('data-flow-id') ?? '',
      ceremonyId: dialog.getAttribute('data-ceremony-id') ?? '',
      continueEnabled: !!button && !button.hasAttribute('disabled'),
    };
  });
}

/** A Playwright dialog/ceremony gate. All unexpected prompts are declined before acceptance. */
/** @param {NativeNamedPaymentSnapshot} snapshot @param {(entry:ReviewObservation)=>Promise<void>|void} persist */
export function nativeNamedPaymentReviewGuard(snapshot, persist) {
  const expected = namedPaymentSnapshot(snapshot);
  let armed = false;
  let accepted = 0;
  let ceremonies = 0;
  /** @type {Error|undefined} */
  let failure;
  /** @type {Array<Extract<ReviewObservation,{type:'confirm'}>>} */
  const observations = [];

  /** @param {string} reason */
  function refuse(reason) {
    failure ??= new Error(reason);
    return false;
  }

  /** @param {NativeCeremonyView|undefined} view @param {()=>Promise<unknown>|unknown} approve @param {()=>Promise<unknown>|unknown} decline */
  async function checkCeremony(view, approve, decline) {
    const expectedStep = expected.ceremonies[ceremonies];
    const valid =
      armed &&
      !failure &&
      accepted === 1 &&
      view !== undefined &&
      expectedStep !== undefined &&
      view.title === expectedStep.title &&
      view.details === expectedStep.details &&
      view.purpose === expectedStep.purpose &&
      view.attempt === expectedStep.attempt &&
      view.rpId === 'localhost' &&
      view.flowId === expected.flowId &&
      UUID.test(view.ceremonyId) &&
      view.continueEnabled === true;
    if (!valid) {
      refuse('Unexpected or changed named-payment credential ceremony.');
      try {
        await decline();
      } catch {
        // The refusal remains latched even if the page closes during cancellation.
      }
      return false;
    }
    assert.ok(view);
    ceremonies += 1;
    try {
      await persist({ type: 'ceremony', purpose: view.purpose, attempt: view.attempt });
      await approve();
      return true;
    } catch (error) {
      refuse(`Named-payment ceremony acceptance failed: ${String(error)}`);
      try {
        await decline();
      } catch {
        // Preserve the refusal; the original operation still needs inspection.
      }
      return false;
    }
  }

  return Object.freeze({
    arm() {
      assert.equal(armed, false);
      assert.equal(failure, undefined);
      armed = true;
    },
    /** @param {NativeDialog} dialog */
    async dialog(dialog) {
      const message = dialog.message();
      const valid =
        armed &&
        !failure &&
        accepted === 0 &&
        dialog.type() === 'confirm' &&
        message === expectedNamedPaymentReview(expected);
      if (!valid) {
        refuse('Unexpected, changed or duplicate named-payment review dialog.');
        await dialog.dismiss().catch(() => {});
        return false;
      }
      // Reserve the only acceptance before awaiting either storage or the browser.
      accepted = 1;
      const observation = Object.freeze({
        type: 'confirm',
        requestId: expected.requestId,
        messageSha256: createHash('sha256').update(message).digest('hex'),
      });
      observations.push(observation);
      try {
        await persist(observation);
        await dialog.accept();
        return true;
      } catch (error) {
        refuse(`Named-payment review acceptance failed: ${String(error)}`);
        await dialog.dismiss().catch(() => {});
        return false;
      }
    },
    ceremony: checkCeremony,
    /** @param {NativePage} page */
    async handleVisibleCeremony(page) {
      return checkCeremony(
        await visibleNamedPaymentCeremony(page),
        () => page.locator('#ceremony-continue').click(),
        () => page.locator('#ceremony-cancel').click(),
      );
    },
    assertHealthy() {
      if (failure) throw failure;
    },
    assertComplete() {
      if (failure) throw failure;
      assert.equal(accepted, 1, 'Expected one exact named-payment review.');
      assert.equal(ceremonies, expected.ceremonies.length, 'Expected ceremony count differs.');
    },
    observations: () => [...observations],
  });
}
