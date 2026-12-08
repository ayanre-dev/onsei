import { SEEK_MIN_INTERVAL_MS } from '../net/defaults';

/**
 * Every AVPlayer seek is a new Range request to the server. This lets through at most one
 * seek per interval; extra calls collapse into one trailing seek to the latest target.
 * Pure (seek function injected) so it can be unit tested.
 */
export function createSeekGuard(seekFn: (sec: number) => void, intervalMs = SEEK_MIN_INTERVAL_MS) {
  let last = -Infinity;
  let pending: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  return function guardedSeek(sec: number) {
    const wait = last + intervalMs - Date.now();
    if (wait <= 0 && !timer) {
      last = Date.now();
      seekFn(sec);
      return;
    }
    pending = sec;
    if (!timer) {
      timer = setTimeout(() => {
        timer = null;
        last = Date.now();
        const target = pending as number;
        pending = null;
        seekFn(target);
      }, Math.max(0, wait));
    }
  };
}
