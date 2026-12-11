// Rule 2 for the stream itself (D62): resuming or seeking makes AVPlayer fetch audio from the
// media host, so neither may happen while that host's circuit breaker is open. Every resume
// (player screen, mini player, headphones / lock screen, end of an interruption) and every seek
// checks here first. Loading a track is already guarded by the probe in loadItem.ts.

import TrackPlayer from 'react-native-track-player';
import { circuitOpen } from '../errors';
import { net } from '../net';
import { getItem } from '../store/library';
import { player } from './state';

/** Host of the stream that is loaded now, or null. */
function streamHost(): string | null {
  const id = player.get().itemId;
  const url = id ? getItem(id)?.mediaUrl : undefined;
  if (!url) return null;
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** True (and the player shows the breaker countdown) when the stream's host is paused. */
export function streamBlocked(): boolean {
  const host = streamHost();
  if (!host) return false;
  const until = net.backoff.openUntil(host);
  if (!until) return false;
  player.set({ error: circuitOpen(host, until) });
  return true;
}

/** The only way to resume outside loadItem.ts. */
export async function resumePlayback(): Promise<void> {
  if (streamBlocked()) {
    await TrackPlayer.pause().catch(() => {});
    return;
  }
  await TrackPlayer.play();
}
