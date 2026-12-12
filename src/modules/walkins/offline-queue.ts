// Kiosk offline queue (browser only). A check-in that cannot reach the server is kept in IndexedDB and replayed
// when the network returns. Each item carries its clientId, and the server is idempotent per clientId, so a
// replay after a lost response never creates a second walk-in.

const DB_NAME = 'pos-kiosk';
const STORE = 'queue';

export interface QueuedCheckIn {
  clientId: string;
  endpoint: string;
  body: Record<string, unknown>;
  queuedAt: string;
  attempts: number;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'clientId' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const r = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(r.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export function queueAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

export async function enqueue(item: Omit<QueuedCheckIn, 'queuedAt' | 'attempts'>): Promise<void> {
  await run('readwrite', (s) => s.put({ ...item, queuedAt: new Date().toISOString(), attempts: 0 } satisfies QueuedCheckIn));
}

export async function pending(): Promise<QueuedCheckIn[]> {
  if (!queueAvailable()) return [];
  const all = await run('readonly', (s) => s.getAll() as IDBRequest<QueuedCheckIn[]>);
  return all.sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
}

async function remove(clientId: string): Promise<void> {
  await run('readwrite', (s) => s.delete(clientId));
}

async function bump(item: QueuedCheckIn): Promise<void> {
  await run('readwrite', (s) => s.put({ ...item, attempts: item.attempts + 1 }));
}

/** True when the request failed because the device is offline or the server is unreachable. */
export function isNetworkError(e: unknown): boolean {
  return e instanceof TypeError || (typeof navigator !== 'undefined' && navigator.onLine === false);
}

let flushing: Promise<number> | null = null;

/**
 * Sends queued check-ins oldest first. Stops at the first network failure (still offline). Drops items the
 * server rejects as invalid (4xx other than 401, 408 and 429) so one bad item never blocks the queue.
 * Returns how many are still waiting.
 */
export function flush(): Promise<number> {
  flushing ??= (async () => {
    try {
      for (const item of await pending()) {
        let res: Response;
        try {
          res = await fetch(item.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item.body), credentials: 'same-origin' });
        } catch {
          break;
        }
        if (res.ok) await remove(item.clientId);
        else if (res.status >= 400 && res.status < 500 && ![401, 408, 429].includes(res.status)) await remove(item.clientId);
        else {
          await bump(item);
          break;
        }
      }
      return (await pending()).length;
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}
