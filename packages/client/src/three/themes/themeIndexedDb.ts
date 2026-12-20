import type { ThemePackBundle } from '@mahjong/shared';

const DB_NAME = 'mcr_mahjong_themes_v1';
const DB_VERSION = 1;
const STORE_CACHE = 'bundle_cache';
const STORE_LOCAL = 'local_drafts';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_CACHE)) {
          db.createObjectStore(STORE_CACHE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_LOCAL)) {
          db.createObjectStore(STORE_LOCAL, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

interface StoredBundleRecord {
  id: string;
  contentHash: string;
  bundle: ThemePackBundle;
  updatedAt: number;
}

export async function getCachedServerBundle(
  id: string,
  expectedHash?: string
): Promise<ThemePackBundle | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_CACHE, 'readonly');
      const req = tx.objectStore(STORE_CACHE).get(id);
      req.onsuccess = () => {
        const rec = req.result as StoredBundleRecord | undefined;
        if (!rec?.bundle) {
          resolve(null);
          return;
        }
        if (expectedHash && rec.contentHash !== expectedHash) {
          resolve(null);
          return;
        }
        resolve(rec.bundle);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listCachedServerBundles(): Promise<ThemePackBundle[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_CACHE, 'readonly');
      const req = tx.objectStore(STORE_CACHE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredBundleRecord[] | undefined) ?? [];
        resolve(rows.map((r) => r.bundle).filter(Boolean));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function putCachedServerBundle(bundle: ThemePackBundle): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_CACHE, 'readwrite');
      const rec: StoredBundleRecord = {
        id: bundle.catalog.id,
        contentHash: bundle.catalog.contentHash,
        bundle,
        updatedAt: Date.now(),
      };
      tx.objectStore(STORE_CACHE).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteCachedServerBundle(id: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_CACHE, 'readwrite');
      tx.objectStore(STORE_CACHE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function listLocalDraftBundles(): Promise<ThemePackBundle[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LOCAL, 'readonly');
      const req = tx.objectStore(STORE_LOCAL).getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredBundleRecord[] | undefined) ?? [];
        resolve(rows.map((r) => r.bundle).filter(Boolean));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function getLocalDraftBundle(id: string): Promise<ThemePackBundle | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LOCAL, 'readonly');
      const req = tx.objectStore(STORE_LOCAL).get(id);
      req.onsuccess = () => {
        const rec = req.result as StoredBundleRecord | undefined;
        resolve(rec?.bundle ?? null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function putLocalDraftBundle(bundle: ThemePackBundle): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LOCAL, 'readwrite');
      const rec: StoredBundleRecord = {
        id: bundle.catalog.id,
        contentHash: bundle.catalog.contentHash,
        bundle,
        updatedAt: Date.now(),
      };
      tx.objectStore(STORE_LOCAL).put(rec);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteLocalDraftBundle(id: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LOCAL, 'readwrite');
      tx.objectStore(STORE_LOCAL).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
