import { STORAGE_INDEX_KEY, storagePageKey } from '../model/constants';
import type { Component, Connection, Page, PageMeta } from '../model/types';

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

const PAGE_PREFIX = storagePageKey('');

function parse(raw: string | null): unknown {
  if (raw == null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function isPage(v: unknown): v is Page {
  if (!v || typeof v !== 'object') return false;
  const p = v as Partial<Page>;
  return (
    typeof p.name === 'string' &&
    Array.isArray(p.components) &&
    Array.isArray(p.connections) &&
    p.components.every(isComponent) &&
    p.connections.every(isConnection)
  );
}

function isComponent(v: unknown): v is Component {
  const c = v as Partial<Component>;
  return (
    !!c &&
    typeof c.id === 'string' &&
    ['box', 'diamond', 'ellipse', 'table'].includes(c.type as string) &&
    [c.x, c.y, c.w, c.h].every((n) => typeof n === 'number' && Number.isFinite(n)) &&
    typeof c.text === 'string'
  );
}

function isConnection(v: unknown): v is Connection {
  const k = v as Partial<Connection>;
  return !!k && typeof k.id === 'string' && !!k.from && !!k.to;
}

/**
 * The ordered page list. Pages whose data exists but that are missing from the index
 * (a write interrupted between the two keys) are appended rather than lost.
 */
export function loadIndex(storage: StorageLike): PageMeta[] {
  const raw = parse(storage.getItem(STORAGE_INDEX_KEY));
  const index: PageMeta[] = Array.isArray(raw)
    ? raw.filter(
        (m): m is PageMeta => !!m && typeof m.id === 'string' && typeof m.name === 'string',
      )
    : [];
  const known = new Set(index.map((m) => m.id));
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key || !key.startsWith(PAGE_PREFIX)) continue;
    const id = key.slice(PAGE_PREFIX.length);
    if (known.has(id)) continue;
    const page = parse(storage.getItem(key));
    if (isPage(page)) {
      index.push({ id, name: page.name });
      known.add(id);
    }
  }
  return index;
}

export function loadPage(storage: StorageLike, id: string): Page | null {
  const page = parse(storage.getItem(storagePageKey(id)));
  return isPage(page) ? page : null;
}

/** Throws if the browser refuses the write (quota full); the caller reports it. */
export function savePage(storage: StorageLike, id: string, page: Page): void {
  storage.setItem(storagePageKey(id), JSON.stringify(page));
}

export function saveIndex(storage: StorageLike, index: PageMeta[]): void {
  storage.setItem(STORAGE_INDEX_KEY, JSON.stringify(index));
}

export function removePage(storage: StorageLike, id: string): void {
  storage.removeItem(storagePageKey(id));
}

export function describeSaveError(e: unknown): string {
  const quota =
    e instanceof DOMException &&
    (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22);
  return quota
    ? 'Not saved: browser storage is full. Delete some old pages to free space.'
    : 'Not saved: the browser refused to write to local storage.';
}

/** In-memory storage, for tests and for browsers where localStorage is unavailable. */
export function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    key: (i) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
  };
}
