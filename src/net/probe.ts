import { notAudio } from '../errors';
import { GetOptions, NetClient, hostOf } from './client';
import { inspectPlaylist, isHlsUrl } from './hls';

export interface FileProbeResult {
  kind: 'file';
  /** Total file length from Content-Range, if the server supports ranges. */
  totalLength?: number;
  /** First 10 bytes of the file (the ID3 header), if the server supports ranges. */
  head?: Uint8Array;
  rangeSupported: boolean;
}

export interface HlsProbeResult {
  kind: 'hls';
  master: boolean;
  /** Known only for a finished media playlist. */
  durationSec?: number;
}

export type ProbeResult = FileProbeResult | HlsProbeResult;

const AUDIO_TYPE = /^(audio\/|application\/octet-stream|binary\/octet-stream)/i;
const HTML_TYPE = /^(text\/html|application\/xhtml)/i;

/** Picks the right probe for the URL: HLS playlist or single audio file. */
export function probe(net: NetClient, mediaUrl: string, opts: GetOptions = {}): Promise<ProbeResult> {
  return isHlsUrl(mediaUrl) ? probeHls(net, mediaUrl, opts) : probeFile(net, mediaUrl, opts);
}

/**
 * One request that is both the "is this URL alive and audio?" probe and the ID3 header read
 * (CLAUDE.md D1): GET with Range: bytes=0-9.
 */
export async function probeFile(net: NetClient, mediaUrl: string, opts: GetOptions = {}): Promise<FileProbeResult> {
  const res = await net.get(mediaUrl, { ...opts, range: [0, 9], bytes: true, cache: false });
  const type = res.header('content-type');
  if (type && !AUDIO_TYPE.test(type)) throw notAudio(hostOf(mediaUrl));
  if (res.rangeIgnored) return { kind: 'file', rangeSupported: false };
  const cr = res.header('content-range'); // "bytes 0-9/123456"
  const total = cr ? Number(cr.split('/')[1]) : NaN;
  return {
    kind: 'file',
    rangeSupported: true,
    totalLength: Number.isFinite(total) ? total : undefined,
    head: res.bytes,
  };
}

/**
 * HLS: one GET of the playlist itself (small text, no Range). Surfaces 403/404/429 before
 * AVPlayer hides them, and rejects HTML (captive portal / block page). No variant or segment
 * is ever requested here, and there is no ID3 step: chapters come only from the adapter.
 */
export async function probeHls(net: NetClient, mediaUrl: string, opts: GetOptions = {}): Promise<HlsProbeResult> {
  const res = await net.get(mediaUrl, { ...opts, range: undefined, bytes: false, cache: false });
  const type = res.header('content-type');
  if (type && HTML_TYPE.test(type)) throw notAudio(hostOf(mediaUrl));
  const info = inspectPlaylist(res.text ?? '');
  if (!info) throw notAudio(hostOf(mediaUrl));
  return { kind: 'hls', master: info.master, ...(info.durationSec != null ? { durationSec: info.durationSec } : {}) };
}
