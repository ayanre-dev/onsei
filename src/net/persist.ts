// Tiny persisted value: loaded once, kept in memory, written through on every change.
// Breaker, backoff, budget and cache all use this so an app restart can't reset them.

export interface KV {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export class Persisted<T> {
  value: T;
  private writing: Promise<void> = Promise.resolve();

  constructor(
    private kv: KV,
    private key: string,
    initial: T,
  ) {
    this.value = initial;
  }

  async load(): Promise<void> {
    try {
      const raw = await this.kv.getItem(this.key);
      if (raw != null) this.value = JSON.parse(raw) as T;
    } catch {
      // corrupt storage: keep the initial value
    }
  }

  save(): Promise<void> {
    const snapshot = JSON.stringify(this.value);
    this.writing = this.writing.then(() => this.kv.setItem(this.key, snapshot)).catch(() => {});
    return this.writing;
  }
}

export function memoryKV(): KV & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => {
      data.set(k, v);
    },
  };
}

/**
 * Same storage, separate keys: `onsei:net:breaker` → `onsei:<name>:net:breaker`.
 * Lets a second NetClient keep its own persisted state without overwriting the first one's.
 */
export function prefixedKV(kv: KV, name: string): KV {
  const map = (k: string) => k.replace(/^onsei:/, `onsei:${name}:`);
  return {
    getItem: (k) => kv.getItem(map(k)),
    setItem: (k, v) => kv.setItem(map(k), v),
  };
}
