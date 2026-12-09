import TrackPlayer, { Capability } from 'react-native-track-player';

/**
 * Ask AVPlayer to keep up to 25 min of audio buffered ahead (memory only, ~25-40 MB), so a
 * dropped connection doesn't stop playback right away. A hint: iOS may buffer less (D44).
 */
export const BUFFER_AHEAD_SEC = 25 * 60;

let ready: Promise<void> | null = null;

export function setupPlayer(): Promise<void> {
  ready ??= (async () => {
    try {
      // We handle interruptions ourselves in service.ts (no auto-resume after permanent ones).
      await TrackPlayer.setupPlayer({ autoHandleInterruptions: false, minBuffer: BUFFER_AHEAD_SEC });
    } catch {
      // already set up (fast refresh)
    }
    await TrackPlayer.updateOptions({
      capabilities: [
        Capability.Play,
        Capability.Pause,
        Capability.SeekTo,
        Capability.SkipToNext,
        Capability.SkipToPrevious,
        Capability.JumpForward,
        Capability.JumpBackward,
      ],
      forwardJumpInterval: 30,
      backwardJumpInterval: 15,
      progressUpdateEventInterval: 1,
    });
  })();
  return ready;
}
