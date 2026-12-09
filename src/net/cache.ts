import { PAGE_CACHE_MAX_CHARS, PAGE_CACHE_MAX_ENTRIES } from './defaults';
import { KV, Persisted } from './persist';

export interface CacheEntry {
  url: string;
  status: number;
  contentType: string | null;
  text: string;
  etag: string | null;
  lastModified: string | null;
  freshUntil: number;
  usedAt: number;
  /** When the body was downloaded (or last confirmed by a 304). Older entries lack it. */
  savedAt?: number;
}

/** Text responses (pages, JSON) only. LRU, persisted. Errors are never cached. */
export class PageCache {
  private store: Persisted<Record<string, CacheEntry>>;
  constructor(kv: KV) {
    this.store = new Persisted<Record<string, CacheEntry>>(kv, 'onsei:net:cache', {});
  }
  load = () => this.store.load();

  /** Entry if present (fresh or stale). */
  peek(url: string): CacheEntry | undefined {
    return this.store.value[url];
  }

  fresh(url: string): CacheEntry | undefined {
    const e = this.store.value[url];
    if (!e || e.freshUntil <= Date.now()) return undefined;
    e.usedAt = Date.now();
    return e;
  }

  put(entry: Omit<CacheEntry, 'usedAt' | 'savedAt'>): void {
    this.store.value[entry.url] = { ...entry, usedAt: Date.now(), savedAt: Date.now() };
    // Evict least recently used until both the entry count and the total size fit.
    const v = this.store.value;
    const keys = Object.keys(v).sort((a, b) => v[a].usedAt - v[b].usedAt);
    let chars = keys.reduce((n, k) => n + v[k].text.length, 0);
    let count = keys.length;
    for (const k of keys) {
      if (count <= PAGE_CACHE_MAX_ENTRIES && chars <= PAGE_CACHE_MAX_CHARS) break;
      if (k === entry.url && count === 1) break;
      chars -= v[k].text.length;
      count -= 1;
      delete v[k];
    }
    this.store.save();
  }

  refresh(url: string, freshUntil: number): void {
    const e = this.store.value[url];
    if (e) {
      e.freshUntil = freshUntil;
      e.usedAt = Date.now();
      e.savedAt = Date.now();
      this.store.save();
    }
  }

  delete(url: string): void {
    delete this.store.value[url];
    this.store.save();
  }

  clear(): void {
    this.store.value = {};
    this.store.save();
  }
}
