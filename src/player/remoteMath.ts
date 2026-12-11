// What a play/pause from headphones or the lock screen should do (D59). Pure, so it is tested
// without the native player.
//
// Why: headphones send one "toggle" command, and react-native-track-player 4.1.2 turns it into
// Play only when its native state is exactly "paused"; in any other state (ready, buffering,
// stopped, ended, failed…) it sends Pause again, so a paused track could never be resumed from
// the headphones. Here the real state decides, not the command's name.

/** RNTP `State` values (strings), so this file doesn't import the native module. */
export type PlayerState = 'none' | 'ready' | 'playing' | 'paused' | 'stopped' | 'loading' | 'buffering' | 'error' | 'ended' | string;

export type RemoteAction =
  /** Resume. */
  | 'play'
  /** Pause. */
  | 'pause'
  /** The track had finished: back to the start, then play. No request. */
  | 'restart'
  /** Nothing is loaded (or the player failed): load the item again at the saved position. One probe, through the breaker. */
  | 'reload'
  /** Nothing to do. */
  | 'none';

export function remoteAction(
  command: 'play' | 'pause',
  s: { state: PlayerState; playWhenReady: boolean; hasItem: boolean; loading: boolean },
): RemoteAction {
  // No item, or the app is already loading one: never start a second load from a button.
  if (!s.hasItem || s.loading) return 'none';
  if (s.state === 'ended') return 'restart';
  if (s.state === 'none' || s.state === 'stopped' || s.state === 'error') return 'reload';
  if (command === 'play') return 'play';
  // "Pause": pause only if something is actually playing or about to; otherwise it was a toggle
  // meant to resume.
  if (s.state === 'playing') return 'pause';
  if ((s.state === 'loading' || s.state === 'buffering') && s.playWhenReady) return 'pause';
  return 'play';
}
