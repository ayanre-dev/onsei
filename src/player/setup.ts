import TrackPlayer, { Capability } from 'react-native-track-player';

let ready: Promise<void> | null = null;

export function setupPlayer(): Promise<void> {
  ready ??= (async () => {
    try {
      // We handle interruptions ourselves in service.ts (no auto-resume after permanent ones).
      await TrackPlayer.setupPlayer({ autoHandleInterruptions: false });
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
