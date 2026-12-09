// RNTP playback service: lock screen / headphone / interruption events.

import TrackPlayer, { Event, State } from 'react-native-track-player';
import { savePosition } from '../store/library';
import { onPlaybackError } from './loadItem';
import { guardedSeek, jump, nextChapter, previousChapter } from './seek';
import { player } from './state';

let lastSaved = 0;
let wasPlayingBeforeDuck = false;

function saveNow(): void {
  const { itemId, position } = player.get();
  if (itemId && position > 0) savePosition(itemId, position);
  lastSaved = Date.now();
}

export default async function service(): Promise<void> {
  TrackPlayer.addEventListener(Event.RemotePlay, () => TrackPlayer.play());
  TrackPlayer.addEventListener(Event.RemotePause, () => {
    void TrackPlayer.pause();
    saveNow();
  });
  TrackPlayer.addEventListener(Event.RemoteNext, nextChapter);
  TrackPlayer.addEventListener(Event.RemotePrevious, previousChapter);
  TrackPlayer.addEventListener(Event.RemoteSeek, (e) => guardedSeek(e.position));
  TrackPlayer.addEventListener(Event.RemoteJumpForward, (e) => jump(e.interval || 30));
  TrackPlayer.addEventListener(Event.RemoteJumpBackward, (e) => jump(-(e.interval || 15)));

  // Calls, Siri, alarms. Never auto-resume after a permanent interruption.
  TrackPlayer.addEventListener(Event.RemoteDuck, async (e) => {
    if (e.paused) {
      const { state } = await TrackPlayer.getPlaybackState();
      wasPlayingBeforeDuck = state === State.Playing;
      await TrackPlayer.pause();
      saveNow();
    } else if (!e.permanent && wasPlayingBeforeDuck) {
      wasPlayingBeforeDuck = false;
      await TrackPlayer.play();
    } else {
      wasPlayingBeforeDuck = false;
    }
  });

  TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, (e) => {
    player.set({ position: e.position, duration: e.duration, buffered: e.buffered ?? 0 });
    if (Date.now() - lastSaved >= 15_000) saveNow();
  });

  TrackPlayer.addEventListener(Event.PlaybackState, (e) => {
    if (e.state === State.Paused || e.state === State.Stopped) saveNow();
  });

  TrackPlayer.addEventListener(Event.PlaybackError, () => {
    saveNow();
    void onPlaybackError();
  });
}
