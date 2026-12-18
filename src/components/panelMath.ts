// The player panel's decisions (D80), pure and tested. Worklets: they run on the UI thread while
// the finger moves. Positions go from 0 (closed / mini) to 1 (open).

export function mix(a: number, b: number, t: number): number {
  'worklet';
  return a + (b - a) * t;
}

export function clamp01(v: number): number {
  'worklet';
  return Math.max(0, Math.min(1, v));
}

/** Speed (px/s) that counts as a flick, whatever the distance. */
const FLICK = 450;
/** Let go slowly: this much of the way is enough to change, otherwise it springs back. */
const ENOUGH = 0.18;

/** Where it settles when the finger lets go. `velocityY` is positive when moving down. */
export function settle(startedOpen: boolean, position: number, velocityY: number): 0 | 1 {
  'worklet';
  if (velocityY > FLICK) return 0;
  if (velocityY < -FLICK) return 1;
  return startedOpen ? (position > 1 - ENOUGH ? 1 : 0) : position > ENOUGH ? 1 : 0;
}

/**
 * One vertical drag moves one thing: the open track list, the open player (down closes it, up
 * brings the tracks), or the mini player.
 */
export function drag(
  start: { player: number; tracks: number },
  dy: number,
  travel: { player: number; tracks: number },
  hasTracks: boolean,
): { player: number; tracks: number } {
  'worklet';
  if (start.tracks > 0.5) return { player: 1, tracks: clamp01(1 - dy / travel.tracks) };
  if (start.player > 0.5) {
    if (dy < 0) return { player: 1, tracks: hasTracks ? clamp01(-dy / travel.tracks) : 0 };
    return { player: clamp01(1 - dy / travel.player), tracks: 0 };
  }
  return { player: clamp01(-dy / travel.player), tracks: 0 };
}
