import { notAudio } from '../errors';
import { GetOptions, NetClient, hostOf } from './client';

export interface ProbeResult {
  /** Total file length from Content-Range, if the server supports ranges. */
  totalLength?: number;
  /** First 10 bytes of the file (the ID3 header), if the server supports ranges. */
  head?: Uint8Array;
  rangeSupported: boolean;
}

const AUDIO_TYPE = /^(audio\/|application\/octet-stream|binary\/octet-stream)/i;

/**
 * One request that is both the "is this URL alive and audio?" probe and the ID3 header read
 * (CLAUDE.md D1): GET with Range: bytes=0-9.
 */
export async function probe(net: NetClient, mediaUrl: string, opts: GetOptions = {}): Promise<ProbeResult> {
  const res = await net.get(mediaUrl, { ...opts, range: [0, 9], bytes: true, cache: false });
  const type = res.header('content-type');
  if (type && !AUDIO_TYPE.test(type)) throw notAudio(hostOf(mediaUrl));
  if (res.rangeIgnored) return { rangeSupported: false };
  const cr = res.header('content-range'); // "bytes 0-9/123456"
  const total = cr ? Number(cr.split('/')[1]) : NaN;
  return {
    rangeSupported: true,
    totalLength: Number.isFinite(total) ? total : undefined,
    head: res.bytes,
  };
}
