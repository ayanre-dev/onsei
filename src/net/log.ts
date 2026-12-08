import { LOG_SIZE } from './defaults';

export interface LogEntry {
  at: number;
  host: string;
  method: string;
  path: string;
  range?: string;
  status: number | string; // number, or 'error' / 'aborted' / 'blocked'
  ms: number;
  attempt: number;
  session?: number;
}

/** Ring buffer of recent requests. No bodies, no cookies. Shown in Settings (dev builds). */
export class NetLog {
  private items: LogEntry[] = [];
  private listeners = new Set<() => void>();

  add(e: LogEntry): void {
    this.items.push(e);
    if (this.items.length > LOG_SIZE) this.items.shift();
    this.listeners.forEach((l) => l());
  }

  all(): LogEntry[] {
    return [...this.items].reverse();
  }

  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}
