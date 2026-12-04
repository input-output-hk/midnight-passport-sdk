import { MUTATION_MAX_BYTES } from '@input-output-hk/mn-passport-account';
import type { MutationByteStore } from '@input-output-hk/mn-passport-account/ports';

const MAX_CIPHERTEXT_BYTES = MUTATION_MAX_BYTES + 28;
const ID = /^[0-9a-f]{32}$/;
const NAME = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/;
const typedArrayByteLength = Object.getOwnPropertyDescriptor(
  Object.getPrototypeOf(Uint8Array.prototype),
  'byteLength',
)?.get;
const unavailable = (): never => {
  throw new Error(
    'Protected browser mutation storage is unavailable; preserve the original operation.',
  );
};

function copyBytes(value: unknown): Uint8Array {
  try {
    if (!(value instanceof Uint8Array)) return unavailable();
    const length: unknown = typedArrayByteLength?.call(value);
    if (typeof length !== 'number' || length < 29 || length > MAX_CIPHERTEXT_BYTES)
      return unavailable();
    // The intrinsic typed-array constructor ignores caller iterators and shadowed lengths.
    return new Uint8Array(value);
  } catch {
    return unavailable();
  }
}

function savedRecord(value: unknown): { revision: number; bytes: Uint8Array } | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return unavailable();
  const row = value as { revision?: unknown; bytes?: unknown };
  if (!Number.isSafeInteger(row.revision) || (row.revision as number) < 0) return unavailable();
  return { revision: row.revision as number, bytes: copyBytes(row.bytes) };
}

/** An origin-scoped encrypted-journal byte store. Requests strict IndexedDB durability and refuses if the transaction does not report it.
 * This is a browser hint, not proof of physical fsync or protection from site-data removal.
 * This stores only ciphertext from encryptedMutationJournal, never plaintext keys.
 */
export async function createBrowserMutationByteStore(options: {
  indexedDB: IDBFactory;
  databaseName: string;
}): Promise<MutationByteStore & { close(): void }> {
  if (!NAME.test(options.databaseName)) return unavailable();
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    let settled = false;
    try {
      request = options.indexedDB.open(options.databaseName, 1);
    } catch {
      reject(unavailableError());
      return;
    }
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('records'))
        request.result.createObjectStore('records');
    };
    request.onblocked = request.onerror = () => {
      settled = true;
      reject(unavailableError());
    };
    request.onsuccess = () => {
      if (settled) request.result.close();
      else resolve(request.result);
    };
  });
  let closed = false;
  const close = () => {
    closed = true;
    db.close();
  };
  db.onversionchange = close;
  db.onclose = () => {
    closed = true;
  };
  const transaction = (mode: IDBTransactionMode): IDBTransaction => {
    if (closed) return unavailable();
    let tx: IDBTransaction;
    try {
      tx = db.transaction('records', mode, mode === 'readwrite' ? { durability: 'strict' } : {});
    } catch {
      return unavailable();
    }
    if (mode === 'readwrite' && tx.durability !== 'strict') {
      tx.abort();
      return unavailable();
    }
    return tx;
  };
  return {
    read(id) {
      if (!ID.test(id)) return Promise.reject(unavailableError());
      return new Promise((resolve, reject) => {
        let tx: IDBTransaction;
        try {
          tx = transaction('readonly');
        } catch (error) {
          reject(error);
          return;
        }
        let result: ReturnType<typeof savedRecord>;
        tx.oncomplete = () => resolve(result);
        tx.onabort = tx.onerror = () => reject(unavailableError());
        const request = tx.objectStore('records').get(id);
        request.onsuccess = () => {
          try {
            result = savedRecord(request.result);
          } catch {
            tx.abort();
          }
        };
      });
    },
    compareAndSwap(id, expectedRevision, next) {
      if (
        !ID.test(id) ||
        (expectedRevision !== undefined &&
          (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0)) ||
        !Number.isSafeInteger(next.revision) ||
        next.revision !== (expectedRevision === undefined ? 0 : expectedRevision + 1)
      )
        return Promise.reject(unavailableError());
      let bytes: Uint8Array;
      try {
        bytes = copyBytes(next.bytes);
      } catch (error) {
        return Promise.reject(error);
      }
      return new Promise<boolean>((resolve, reject) => {
        let tx: IDBTransaction;
        try {
          tx = transaction('readwrite');
        } catch (error) {
          reject(error);
          return;
        }
        let published = false;
        tx.oncomplete = () => resolve(published);
        tx.onabort = tx.onerror = () => reject(unavailableError());
        const store = tx.objectStore('records');
        const request = store.get(id);
        request.onsuccess = () => {
          try {
            const previous = savedRecord(request.result);
            if (previous?.revision !== expectedRevision) return;
            store.put({ revision: next.revision, bytes }, id);
            published = true;
          } catch {
            tx.abort();
          }
        };
      });
    },
    close,
  };
}

function unavailableError(): Error {
  return new Error(
    'Protected browser mutation storage is unavailable; preserve the original operation.',
  );
}
