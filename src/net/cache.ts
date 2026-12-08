import { PAGE_CACHE_MAX_ENTRIES } from './defaults';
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

  put(entry: Omit<CacheEntry, 'usedAt'>): void {
    this.store.value[entry.url] = { ...entry, usedAt: Date.now() };
    const keys = Object.keys(this.store.value);
    if (keys.length > PAGE_CACHE_MAX_ENTRIES) {
      keys
        .sort((a, b) => this.store.value[a].usedAt - this.store.value[b].usedAt)
        .slice(0, keys.length - PAGE_CACHE_MAX_ENTRIES)
        .forEach((k) => delete this.store.value[k]);
    }
    this.store.save();
  }

  refresh(url: string, freshUntil: number): void {
    const e = this.store.value[url];
    if (e) {
      e.freshUntil = freshUntil;
      e.usedAt = Date.now();
      this.store.save();
    }
  }

  delete(url: string): void {
    delete this.store.value[url];
    this.store.save();
  }
}
