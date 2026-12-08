import { aborted } from '../errors';
import { sleep } from './sleep';

/**
 * Per-host serial queue. At most one request per host runs at a time, and each one starts
 * at least `intervalMs + random(0..jitterMs)` after the previous one to that host FINISHED.
 */
export class Limiter {
  private tails = new Map<string, Promise<void>>();
  private lastEnd = new Map<string, number>();

  constructor(private random: () => number = Math.random) {}

  async run<T>(
    host: string,
    intervalMs: number,
    jitterMs: number,
    signal: AbortSignal | undefined,
    fn: () => Promise<T>,
  ): Promise<T> {
    const prev = this.tails.get(host) ?? Promise.resolve();
    let release!: () => void;
    const mine = new Promise<void>((r) => (release = r));
    const tail = prev.then(() => mine);
    this.tails.set(host, tail);

    let started = false;
    try {
      await prev;
      if (signal?.aborted) throw aborted();
      const last = this.lastEnd.get(host);
      if (last != null) {
        const wait = last + intervalMs + Math.floor(this.random() * jitterMs) - Date.now();
        await sleep(wait, signal);
      }
      started = true;
      return await fn();
    } finally {
      if (started) this.lastEnd.set(host, Date.now());
      release();
      if (this.tails.get(host) === tail) this.tails.delete(host);
    }
  }

  /** For tests / the network log. */
  lastFinished(host: string): number | undefined {
    return this.lastEnd.get(host);
  }
}
