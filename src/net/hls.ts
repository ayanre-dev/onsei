// Pure HLS playlist inspection. Reads only the playlist text the probe already has;
// never requests variant playlists or segments (AVPlayer does that itself).

export interface PlaylistInfo {
  /** Master playlist (lists variants) vs media playlist (lists segments). */
  master: boolean;
  /** Sum of #EXTINF durations, only for a finished (#EXT-X-ENDLIST) media playlist. */
  durationSec?: number;
}

/** True for URLs whose path ends in .m3u8 / .m3u (query and fragment ignored). */
export function isHlsUrl(url: string): boolean {
  try {
    return /\.m3u8?$/i.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

/** Returns null when the text is not an HLS playlist at all. */
export function inspectPlaylist(text: string): PlaylistInfo | null {
  const body = text.replace(/^﻿/, '');
  if (!body.trimStart().startsWith('#EXTM3U')) return null;
  const lines = body.split(/\r?\n/);
  const master = lines.some((l) => l.startsWith('#EXT-X-STREAM-INF'));
  if (master) return { master: true };

  const ended = lines.some((l) => l.trim() === '#EXT-X-ENDLIST');
  if (!ended) return { master: false };
  let total = 0;
  for (const l of lines) {
    const m = /^#EXTINF:\s*([0-9.]+)/.exec(l);
    if (m) total += Number(m[1]);
  }
  return { master: false, ...(total > 0 ? { durationSec: Math.round(total * 1000) / 1000 } : {}) };
}
