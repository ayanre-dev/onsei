import type { GetOptions, NetClient } from '../net/client';
import { MAX_ID3_TAG_BYTES } from '../net/defaults';
import { parseChapters, parseHeader, RawChapter } from './id3';

/**
 * Given the 10 header bytes from the probe, fetch exactly the tag (one Range request)
 * and parse its chapters. No tag, a huge tag, or any failure → [].
 */
export async function fetchChapters(
  net: NetClient,
  mediaUrl: string,
  head: Uint8Array | undefined,
  opts: GetOptions = {},
): Promise<RawChapter[]> {
  const header = parseHeader(head);
  if (!header || header.size === 0 || header.size > MAX_ID3_TAG_BYTES) return [];
  const res = await net.get(mediaUrl, { ...opts, range: [10, 9 + header.size], bytes: true });
  if (!res.bytes || res.rangeIgnored) return [];
  return parseChapters(header, res.bytes);
}
