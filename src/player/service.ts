// RNTP playback service: lock screen / headphone / interruption events.

import TrackPlayer, { Event, State } from 'react-native-track-player';
import { isCatalogPage } from '../store/catalog';
import { getItem, savePosition, updateItem } from '../store/library';
import { tasteProgress } from '../store/taste';
import { statsFinished, statsListened } from '../store/stats';
import { listenedBetween } from '../store/statsMath';
import { onPlaybackError, playItem } from './loadItem';
import { remoteAction } from './remoteMath';
import { resumePlayback } from './streamGuard';
import { guardedSeek, jump, nextChapter, previousChapter } from './seek';
import { sleepTick } from './sleep';
import { player } from './state';

let lastSaved = 0;
let wasPlayingBeforeDuck = false;
/** Listening stats (D70): the last position report, and seconds listened not yet written. */
let statsItem: string | null = null;
let statsPos: number | null = null;
let statsPending = 0;

/** Count the time between two position reports as listened (seeks and pauses add nothing). */
function countListening(itemId: string | null, position: number): void {
  if (itemId !== statsItem) {
    flushStats();
    statsItem = itemId;
    statsPos = null;
  }
  statsPending += listenedBetween(statsPos, position);
  statsPos = position;
}

/**
 * Write the listened seconds. While playing, only once a minute has built up (each write stores
 * the whole stats record); a pause, track change or error writes whatever is pending.
 */
function flushStats(force = true): void {
  if (!force && statsPending < 60) return;
  const sec = statsPending;
  statsPending = 0;
  if (!statsItem || sec <= 0) return;
  const item = getItem(statsItem);
  if (item) statsListened(item.url, sec, item.title, item.thumb);
}

function saveNow(forceStats = true): void {
  const { itemId, position, duration } = player.get();
  flushStats(forceStats);
  if (itemId && position > 0) {
    savePosition(itemId, position);
    // Taste points (D64): how far a site work was listened to. Never allowed to break playback.
    const item = getItem(itemId);
    if (item && isCatalogPage(item.url) && tasteProgress(item.url, position, duration || item.duration, item.title, item.thumb)) {
      statsFinished();
    }
  }
  lastSaved = Date.now();
}

/** Keep the track length on the library item, for its progress bar. Written only when it changes. */
function rememberDuration(duration: number): void {
  const { itemId } = player.get();
  if (!itemId || !(duration > 0)) return;
  const item = getItem(itemId);
  if (item && Math.abs((item.duration ?? 0) - duration) > 1) updateItem(itemId, { duration: Math.round(duration) });
}

async function onRemote(command: 'play' | 'pause'): Promise<void> {
  const { itemId, loading } = player.get();
  let state: string;
  let playWhenReady: boolean;
  try {
    [{ state }, playWhenReady] = await Promise.all([TrackPlayer.getPlaybackState(), TrackPlayer.getPlayWhenReady()]);
  } catch {
    // Couldn't read the player: do what the button says.
    if (command === 'play') await resumePlayback().catch(() => {});
    else await TrackPlayer.pause().catch(() => {});
    return;
  }
  switch (remoteAction(command, { state, playWhenReady, hasItem: itemId != null, loading })) {
    case 'play':
      await resumePlayback();
      break;
    case 'pause':
      await TrackPlayer.pause();
      saveNow();
      break;
    case 'restart':
      guardedSeek(0);
      await resumePlayback();
      break;
    case 'reload':
      // A person pressed play: one load at the saved position (probe through the breaker).
      if (itemId) await playItem(itemId);
      break;
    case 'none':
      break;
  }
}

export default async function service(): Promise<void> {
  // Headphones send one toggle, which the library may report as Pause even when paused (D59):
  // the player's real state decides what happens.
  TrackPlayer.addEventListener(Event.RemotePlay, () => void onRemote('play'));
  TrackPlayer.addEventListener(Event.RemotePause, () => void onRemote('pause'));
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
      await resumePlayback();
    } else {
      wasPlayingBeforeDuck = false;
    }
  });

  TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, (e) => {
    player.set({ position: e.position, duration: e.duration, buffered: e.buffered ?? 0 });
    countListening(player.get().itemId, e.position);
    if (Date.now() - lastSaved >= 15_000) saveNow(false);
    rememberDuration(e.duration);
    sleepTick();
  });

  TrackPlayer.addEventListener(Event.PlaybackState, (e) => {
    if (e.state === State.Paused || e.state === State.Stopped) saveNow();
  });

  TrackPlayer.addEventListener(Event.PlaybackError, () => {
    saveNow();
    void onPlaybackError();
  });
}
