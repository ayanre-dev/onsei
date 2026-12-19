import { aborted } from '../errors';
import { sleep } from './sleep';

/** Cancelling a waiter releases its own slot without letting others pass the predecessor. */
async function waitForTurn(previous: Promise<void>, signal?: AbortSignal): Promise<void> {
  if (!signal) return previous;
  if (signal.aborted) throw aborted();
  let cancel!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    cancel = () => reject(aborted());
    signal.addEventListener('abort', cancel, { once: true });
  });
  try {
    await Promise.race([previous, cancelled]);
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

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
    void tail.then(() => {
      if (this.tails.get(host) === tail) this.tails.delete(host);
    });

    let started = false;
    try {
      await waitForTurn(prev, signal);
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
    }
  }

  /** For tests / the network log. */
  lastFinished(host: string): number | undefined {
    return this.lastEnd.get(host);
  }
}
