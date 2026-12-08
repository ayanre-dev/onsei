import { KV, Persisted } from './persist';

interface Day {
  day: string;
  count: number;
}

export function localDay(t = Date.now()): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function nextLocalMidnight(t = Date.now()): number {
  const d = new Date(t);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

/** Daily request counter per host. Counts every request actually sent. Persisted. */
export class Budget {
  private store: Persisted<Record<string, Day>>;
  constructor(kv: KV) {
    this.store = new Persisted<Record<string, Day>>(kv, 'onsei:net:budget', {});
  }
  load = () => this.store.load();

  used(host: string): number {
    const e = this.store.value[host];
    return e && e.day === localDay() ? e.count : 0;
  }

  increment(host: string): number {
    const today = localDay();
    const e = this.store.value[host];
    const count = e && e.day === today ? e.count + 1 : 1;
    this.store.value[host] = { day: today, count };
    this.store.save();
    return count;
  }
}
