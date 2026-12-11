/** IndexedDB queue for citizen reports created offline; auto-syncs on 'online'. */
const DB = "mitigaze";
const STORE = "report-queue";

export interface QueuedReport { id?: number; payload: Record<string, unknown>; created_at: string; }

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export const enqueue = (payload: Record<string, unknown>) => tx("readwrite", (s) => s.add({ payload, created_at: new Date().toISOString() }));
export const listQueued = () => tx<QueuedReport[]>("readonly", (s) => s.getAll() as IDBRequest<QueuedReport[]>);
export const removeQueued = (id: number) => tx("readwrite", (s) => s.delete(id));

export async function flushQueue(send: (p: Record<string, unknown>) => Promise<void>): Promise<number> {
  let sent = 0;
  for (const q of await listQueued()) {
    try { await send(q.payload); if (q.id !== undefined) await removeQueued(q.id); sent++; } catch { break; }
  }
  return sent;
}
