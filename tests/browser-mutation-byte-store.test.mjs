import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IDBFactory } from 'fake-indexeddb';
import { createBrowserMutationByteStore } from '../packages/adapter-browser/dist/index.js';

const id = 'ab'.repeat(16);
const bytes = (/** @type {number} */ value) => new Uint8Array(32).fill(value);

test('encrypted browser journal bytes survive reopen and concurrent CAS admits one writer', async () => {
  const indexedDB = new IDBFactory();
  const first = await createBrowserMutationByteStore({ indexedDB, databaseName: 'mutation-test' });
  const second = await createBrowserMutationByteStore({ indexedDB, databaseName: 'mutation-test' });
  try {
    const input = bytes(1);
    const admitted = first.compareAndSwap(id, undefined, { revision: 0, bytes: input });
    input.fill(9);
    assert.equal(await admitted, true);
    const initial = await second.read(id);
    assert.ok(initial);
    assert.deepEqual(initial.bytes, bytes(1));
    const candidates = await Promise.all([
      first.compareAndSwap(id, 0, { revision: 1, bytes: bytes(2) }),
      second.compareAndSwap(id, 0, { revision: 1, bytes: bytes(3) }),
    ]);
    const firstWon = candidates[0];
    assert.deepEqual([...candidates].sort(), [false, true]);
    const saved = await first.read(id);
    assert.ok(saved);
    assert.equal(saved.revision, 1);
    saved.bytes.fill(0);
    const after = await second.read(id);
    assert.ok(after);
    assert.deepEqual(after.bytes, bytes(firstWon ? 2 : 3));
    assert.equal(
      await first.compareAndSwap(id, undefined, { revision: 0, bytes: bytes(4) }),
      false,
    );
    await assert.rejects(first.compareAndSwap(id, 1, { revision: 3, bytes: bytes(5) }));
    await assert.rejects(first.read('not-an-id'));
  } finally {
    first.close();
    second.close();
  }
  const reopened = await createBrowserMutationByteStore({
    indexedDB,
    databaseName: 'mutation-test',
  });
  try {
    const retained = await reopened.read(id);
    assert.ok(retained);
    assert.equal(retained.revision, 1);
  } finally {
    reopened.close();
  }
});

test('corrupt stored ciphertext fails closed without replacing the original', async () => {
  const indexedDB = new IDBFactory();
  const journal = await createBrowserMutationByteStore({
    indexedDB,
    databaseName: 'mutation-corrupt',
  });
  try {
    assert.equal(
      await journal.compareAndSwap(id, undefined, { revision: 0, bytes: bytes(7) }),
      true,
    );
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('mutation-corrupt', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('records', 'readwrite');
        tx.objectStore('records').put({ revision: 0, bytes: new Uint8Array(1) }, id);
        tx.oncomplete = resolve;
        tx.onabort = tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
    await assert.rejects(journal.read(id));
    await assert.rejects(journal.compareAndSwap(id, 0, { revision: 1, bytes: bytes(8) }));
  } finally {
    journal.close();
  }
});

test('PRF-encrypted mutation document reopens from browser storage without plaintext exposure', async () => {
  const { encryptedMutationJournal } = await import('../packages/keys/dist/index.js');
  const indexedDB = new IDBFactory();
  /** @type {import('../packages/account/dist/ports/index.js').MutationPins} */
  const pins = {
    networkId: 'undeployed',
    bindingId: 'acc-s3r1.1',
    manifestSha256: '77fb9c17b0d59047456c43115d9a58f5cb99a226ee73b6b974fd724930c3153f',
    scheme: 'jubjub-schnorr',
  };
  /** @type {import('../packages/account/dist/ports/index.js').PrfKeySource} */
  const source = {
    withSession: async (operation) => operation(),
    deviceSecret: async () => bytes(6),
    deriveSecret: async () => bytes(6),
  };
  /** @type {import('../packages/account/dist/ports/index.js').MutationDocument} */
  const original = {
    version: 1,
    id,
    revision: 0,
    pins,
    intent: { kind: 'create', userName: 'synthetic', retireAuthority: true },
    randomSeed: bytes(4),
    phase: 'pending',
    entries: [],
  };
  const store = await createBrowserMutationByteStore({
    indexedDB,
    databaseName: 'mutation-encrypted',
  });
  try {
    const journal = encryptedMutationJournal(pins, source, store);
    assert.equal(await journal.compareAndSwap(id, undefined, original), true);
    const raw = await store.read(id);
    assert.ok(raw);
    assert.equal(Buffer.from(raw.bytes).includes(Buffer.from('synthetic')), false);
    assert.equal(Buffer.from(raw.bytes).includes(Buffer.from('retireAuthority')), false);
  } finally {
    store.close();
  }
  const reopened = await createBrowserMutationByteStore({
    indexedDB,
    databaseName: 'mutation-encrypted',
  });
  try {
    assert.deepEqual(await encryptedMutationJournal(pins, source, reopened).read(id), original);
    await assert.rejects(
      encryptedMutationJournal({ ...pins, networkId: 'preprod' }, source, reopened).read(id),
    );
  } finally {
    reopened.close();
  }
});

test('a browser that does not report strict write durability cannot acknowledge a journal revision', async () => {
  const underlying = new IDBFactory();
  /** @type {IDBFactory} */
  const indexedDB = /** @type {IDBFactory} */ (
    /** @type {unknown} */ ({
      open(/** @type {string} */ name, /** @type {number} */ version) {
        const request = underlying.open(name, version);
        request.addEventListener('success', () => {
          const db = request.result;
          const original = db.transaction.bind(db);
          db.transaction = (
            /** @type {Parameters<typeof original>[0]} */ stores,
            /** @type {Parameters<typeof original>[1]} */ mode,
            /** @type {Parameters<typeof original>[2]} */ options,
          ) => {
            const tx = original(stores, mode, options);
            if (mode === 'readwrite') Object.defineProperty(tx, 'durability', { value: 'default' });
            return tx;
          };
        });
        return request;
      },
    })
  );
  const store = await createBrowserMutationByteStore({ indexedDB, databaseName: 'mutation-weak' });
  try {
    await assert.rejects(store.compareAndSwap(id, undefined, { revision: 0, bytes: bytes(1) }));
    assert.equal(await store.read(id), undefined);
  } finally {
    store.close();
  }
});
