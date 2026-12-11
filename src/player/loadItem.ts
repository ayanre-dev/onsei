// The ONLY code that puts audio into the player queue. One stream app-wide.
// Order: abort previous → resolve → probe (also reads ID3 header) → chapters → reset → add → seek → play.
// HLS (.m3u8): the probe reads the playlist once; no ID3 step, chapters come only from the adapter.

import NetInfo from '@react-native-community/netinfo';
import TrackPlayer, { TrackType } from 'react-native-track-player';
import { adapterFor } from '../adapters/registry';
import type { ResolvedItem } from '../adapters/types';
import { fetchChapters } from '../chapters/fetchTag';
import { normalizeChapters } from '../chapters/normalize';
import { isAppError, networkError, offline, playerError } from '../errors';
import { LoadSession } from '../net/client';
import { buildHeaders } from '../net/headers';
import { net } from '../net';
import { probe } from '../net/probe';
import { getItem, library, markPlayed, updateItem } from '../store/library';
import { settings } from '../store/settings';
import type { Chapter } from '../types';
import { player } from './state';

let current: LoadSession | null = null;
/** PlaybackError auto-recovery is allowed once per item until the user presses play again. */
const errorRetryUsed = new Set<string>();

export function cancelLoad(): void {
  current?.abort();
  current = null;
  player.set({ loading: false, waitingUntil: null });
}

export async function playItem(id: string, opts: { auto?: boolean } = {}): Promise<void> {
  const item = getItem(id);
  if (!item) return;
  if (!opts.auto) errorRetryUsed.delete(id);

  current?.abort();
  const session = new LoadSession();
  current = session;
  player.set({ itemId: id, loading: true, error: null, waitingUntil: null, buffered: 0, chapters: item.chapters ?? [] });

  const unsubscribe = net.subscribe((e) => {
    if (e.type === 'waiting' && current === session) player.set({ waitingUntil: e.until });
  });

  try {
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

    updateItem(id, {
      title: resolved.title || item.title,
      mediaUrl: resolved.mediaUrl,
      expiresAt: resolved.expiresAt,
      totalLength,
      ...(chapters ? { chapters } : {}),
      gone: false,
    });
    if (session.signal.aborted) return;

    // 4. Hand to the native player: always reset first, one item in the queue.
    await TrackPlayer.reset();
    await TrackPlayer.add({
      url: resolved.mediaUrl,
      headers,
      title: resolved.title || item.title,
      // Under the title on the lock screen: voice actors / circle when known (D60).
      artist: getItem(id)?.artist || 'Onsei',
      ...(result.kind === 'hls' ? { type: TrackType.HLS } : {}),
      // Lock-screen artwork only when thumbnails are fully uncensored (D31).
      ...(settings.get().thumbCensor === 0 && item.thumb ? { artwork: item.thumb } : {}),
    });
    // Resume where the person left off, unless they had finished it (then start over).
    const saved = library.get().positions[id] ?? 0;
    const length = getItem(id)?.duration ?? (result.kind === 'hls' ? result.durationSec : undefined);
    const resumeAt = length && saved >= length - 30 ? 0 : saved;
    if (resumeAt > 5) await TrackPlayer.seekTo(resumeAt);
    await TrackPlayer.play();
    if (!opts.auto) markPlayed(id);
    player.set({ loading: false, waitingUntil: null, chapters: chapters ?? [{ title: 'Full track', start: 0 }] });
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
  }
}

/** RNTP PlaybackError: recover once (e.g. Wi-Fi ↔ cellular handoff), never loop. */
export async function onPlaybackError(): Promise<void> {
  const id = player.get().itemId;
  if (!id) return;
  const s = await NetInfo.fetch();
  if (s.isConnected === false || errorRetryUsed.has(id)) {
    await TrackPlayer.pause();
    player.set({ error: s.isConnected === false ? offline() : networkError('stream') });
    return;
  }
  errorRetryUsed.add(id);
  net.noteWake();
  await playItem(id, { auto: true });
}
