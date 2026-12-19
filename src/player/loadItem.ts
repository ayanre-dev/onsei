// The ONLY code that puts audio into the player queue. One stream app-wide.
// Order: abort previous → resolve → probe (also reads ID3 header) → chapters → reset → add → seek → play.
// HLS (.m3u8): the probe reads the playlist once; no ID3 step, chapters come only from the adapter.

import NetInfo from '@react-native-community/netinfo';
import TrackPlayer, { State, TrackType } from 'react-native-track-player';
import { adapterFor } from '../adapters/registry';
import type { ResolvedItem } from '../adapters/types';
import { fetchChapters } from '../chapters/fetchTag';
import { normalizeChapters } from '../chapters/normalize';
import { aborted, cellularDisabled, isAppError, networkError, offline, playerError } from '../errors';
import { LoadSession } from '../net/client';
import { buildHeaders } from '../net/headers';
import { net } from '../net';
import { probe } from '../net/probe';
import { getItem, library, markPlayed, savePosition, updateItem } from '../store/library';
import { settings } from '../store/settings';
import type { Chapter } from '../types';
import { cancelSleep } from './sleep';
import { activeStream, player } from './state';
import { streamError } from './streamGuard';

let current: LoadSession | null = null;
let nativeQueue: Promise<void> = Promise.resolve();

/** Native commands cannot be aborted once sent. Finish each handoff before the next one starts. */
function withNativeQueue(run: () => Promise<void>): Promise<void> {
  const next = nativeQueue.then(run);
  nativeQueue = next.catch(() => {});
  return next;
}

export function cancelLoad(): void {
  if (!current) return;
  current.abort();
  current = null;
  player.set({ loading: false, waitingUntil: null, error: aborted() });
}

/** Stop native playback before a confirmed restore restarts the app. */
export async function stopForRestore(): Promise<void> {
  const hadItem = player.get().itemId !== null;
  cancelLoad();
  cancelSleep();
  player.set({ itemId: null, stream: null, position: 0, duration: 0, buffered: 0, chapters: [], error: null });
  if (hadItem) await withNativeQueue(() => TrackPlayer.reset());
}

export async function playItem(id: string, opts: { auto?: boolean } = {}): Promise<void> {
  const item = getItem(id);
  if (!item) return;

  current?.abort();
  const session = new LoadSession();
  current = session;
  const previous = player.get();
  if (activeStream(previous) && previous.itemId && previous.position > 0) {
    savePosition(previous.itemId, previous.position);
  }
  player.set({
    itemId: id, loading: true, error: null, waitingUntil: null,
    position: 0, duration: 0, buffered: 0, chapters: item.chapters ?? [],
  });

  const unsubscribe = net.subscribe((e) => {
    if (e.type === 'waiting' && e.session === session.id && current === session) player.set({ waitingUntil: e.until });
  });

  try {
    await withNativeQueue(async () => {
      if (!session.signal.aborted && player.get().stream) await TrackPlayer.pause();
    });
    if (session.signal.aborted) return;
    const adapter = adapterFor(item.url);
    const policy = adapter.policy;

    // 1. Resolve (cached mediaUrl is reused unless a signed URL is about to expire)
    const stillValid = item.mediaUrl && (!item.expiresAt || item.expiresAt > Date.now() + 60_000);
    let resolved: ResolvedItem = stillValid
      ? { title: item.title, mediaUrl: item.mediaUrl!, expiresAt: item.expiresAt }
      : await adapter.resolve(item.url, { net, session, transport: 'native', bypassCache: false });

    // 2. Probe (one request: status + content type + ID3 header)
    const headersFor = (url: string) =>
      buildHeaders(url, adapter.headers?.(), undefined /* cookies: added with the first sign-in adapter */);
    let headers = headersFor(resolved.mediaUrl);
    let result;
    try {
      result = await probe(net, resolved.mediaUrl, { session, headers, policy });
    } catch (e) {
      // Expired signed URL: re-resolve ONCE, never retry the same URL.
      if (isAppError(e) && e.kind === 'forbidden' && resolved.expiresAt) {
        resolved = await adapter.resolve(item.url, { net, session, transport: 'native', bypassCache: true });
        headers = headersFor(resolved.mediaUrl);
        result = await probe(net, resolved.mediaUrl, { session, headers, policy });
      } else {
        throw e;
      }
    }

    // 3. Chapters.
    //    File: cache (same file length) → adapter → ID3 tag.
    //    HLS:  adapter → cache (same media URL). Segments carry no ID3 CHAP frames.
    const totalLength = result.kind === 'file' ? result.totalLength : undefined;
    let chapters: Chapter[] | undefined;
    if (result.kind === 'hls') {
      chapters = resolved.chapters ?? (item.mediaUrl === resolved.mediaUrl ? item.chapters : undefined);
    } else {
      chapters =
        item.chapters && item.totalLength != null && item.totalLength === result.totalLength
          ? item.chapters
          : resolved.chapters;
    }
    if (!chapters && result.kind === 'file') {
      try {
        chapters = normalizeChapters(
          await fetchChapters(net, resolved.mediaUrl, result.head, { session, headers, policy }),
        );
      } catch (e) {
        if (isAppError(e) && e.kind === 'aborted') throw e;
        chapters = undefined; // non-fatal: play without chapters, don't cache the failure
      }
    }

    if (session.signal.aborted) return;
    updateItem(id, {
      title: resolved.title || item.title,
      mediaUrl: resolved.mediaUrl,
      expiresAt: resolved.expiresAt,
      totalLength,
      ...(chapters ? { chapters } : {}),
      gone: false,
    });

    // 4. Hand to the native player: always reset first, one item in the queue.
    await withNativeQueue(async () => {
      if (session.signal.aborted) return;
      const mediaUrl = resolved.mediaUrl;
      const checkStream = () => {
        const error = streamError(mediaUrl);
        if (error) throw error;
      };

      const connection = await NetInfo.fetch().catch(() => null);
      if (session.signal.aborted) return;
      if (connection?.isConnected === false || connection?.isInternetReachable === false) throw offline();
      if (connection?.type === 'cellular' && !settings.get().allowCellular) throw cellularDisabled();
      checkStream();
      player.set({ stream: null });
      await TrackPlayer.reset();
      if (session.signal.aborted) return;
      checkStream();
      await TrackPlayer.add({
        url: mediaUrl,
        headers,
        title: resolved.title || item.title,
        // Under the title on the lock screen: voice actors / circle when known (D60).
        artist: getItem(id)?.artist || 'Onsei',
        ...(result.kind === 'hls' ? { type: TrackType.HLS } : {}),
        // Lock-screen artwork only when thumbnails are fully uncensored (D31).
        ...(settings.get().thumbCensor === 0 && item.thumb ? { artwork: item.thumb } : {}),
      });
      if (session.signal.aborted) return;

      const saved = library.get().positions[id] ?? 0;
      const length = getItem(id)?.duration ?? (result.kind === 'hls' ? result.durationSec : undefined);
      const resumeAt = !opts.auto && length && saved >= length - 30 ? 0 : saved;
      checkStream();
      if (resumeAt > 5) await TrackPlayer.seekTo(resumeAt);
      if (session.signal.aborted) return;
      checkStream();
      await TrackPlayer.play();
      const playback = await TrackPlayer.getPlaybackState().catch(() => null);
      if (session.signal.aborted) {
        await TrackPlayer.pause();
        return;
      }
      if (playback?.state === State.Error) throw playerError(playback.error.message);
      if (!opts.auto) markPlayed(id);
      player.set({
        stream: { itemId: id, mediaUrl, networkType: connection?.type, recovered: opts.auto },
        loading: false, waitingUntil: null, position: resumeAt > 5 ? resumeAt : 0, duration: length ?? 0,
        chapters: chapters ?? [{ title: 'Full track', start: 0 }],
      });
    });
  } catch (e) {
    if (current !== session) return; // superseded by a newer load
    if (isAppError(e)) {
      if (e.kind === 'gone') updateItem(id, { gone: true });
      player.set({ loading: false, waitingUntil: null, error: e.kind === 'aborted' ? null : e });
    } else {
      // Not a network error (e.g. the native player rejected the track): say so instead of
      // silently stopping the spinner. Nothing is retried automatically.
      player.set({ loading: false, waitingUntil: null, error: playerError(e instanceof Error ? e.message : String(e)) });
    }
  } finally {
    unsubscribe();
    if (current === session) current = null;
  }
}

/** RNTP PlaybackError: recover once on a Wi-Fi to cellular handoff or vice versa. */
export async function onPlaybackError(): Promise<void> {
  const stream = activeStream(player.get());
  if (!stream) return;
  const id = stream.itemId;
  const s = await NetInfo.fetch().catch(() => null);
  if (activeStream(player.get()) !== stream) return;
  const disconnected = s?.isConnected === false || s?.isInternetReachable === false;
  const cellularOff = s?.type === 'cellular' && !settings.get().allowCellular;
  const handoff =
    (stream.networkType === 'wifi' && s?.type === 'cellular') ||
    (stream.networkType === 'cellular' && s?.type === 'wifi');
  if (handoff && !stream.recovered && !disconnected && !cellularOff) {
    net.noteWake();
    await playItem(id, { auto: true });
    return;
  }
  await TrackPlayer.pause().catch(() => {});
  if (activeStream(player.get()) === stream) {
    player.set({ error: disconnected ? offline() : cellularOff ? cellularDisabled() : networkError('stream') });
  }
}
