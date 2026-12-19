// Rule 2 for the stream itself (D62): resuming or seeking makes AVPlayer fetch audio from the
// media host, so neither may happen while that host's circuit breaker is open. Every resume
// (player screen, mini player, headphones / lock screen, end of an interruption) and every seek
// checks here first. Loading a track is already guarded by the probe in loadItem.ts.

import TrackPlayer from 'react-native-track-player';
import { circuitOpen } from '../errors';
import { net } from '../net';
import { activeStream, player } from './state';

function streamHost(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function streamError(mediaUrl: string) {
  const host = streamHost(mediaUrl);
  const until = host ? net.backoff.openUntil(host) : 0;
  return host && until ? circuitOpen(host, until) : null;
}

/** True (and the player shows the breaker countdown) when the stream's host is paused. */
export function streamBlocked(mediaUrl: string): boolean {
  const error = streamError(mediaUrl);
  if (!error) return false;
  player.set({ error });
  return true;
}

/** The only way to resume outside loadItem.ts. */
export async function resumePlayback(): Promise<void> {
  const stream = activeStream(player.get());
  if (!stream) return;
  if (streamBlocked(stream.mediaUrl)) {
    await TrackPlayer.pause().catch(() => {});
    return;
  }
  await TrackPlayer.play();
  if (player.get().error?.kind === 'circuit' && activeStream(player.get()) === stream) {
    player.set({ error: null });
  }
}
