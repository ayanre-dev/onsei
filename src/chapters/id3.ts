// Pure TypeScript ID3v2.3 / v2.4 chapter parser. No React, no RNTP, no network.
// Reads CHAP frames (+ their TIT2 titles). Order comes from sorting by start time in
// normalize.ts, so CTOC is not needed.

export interface Id3Header {
  major: number; // 3 or 4
  flags: number;
  size: number; // tag size excluding the 10-byte header
}

export interface RawChapter {
  id: string;
  startMs: number;
  endMs: number;
  title?: string;
}

const syncsafe = (b: Uint8Array, o: number) =>
  ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f);
const u32 = (b: Uint8Array, o: number) =>
  ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;

/** Parse the 10-byte header. Returns null if it isn't an ID3v2.3/2.4 tag. */
export function parseHeader(b: Uint8Array | undefined): Id3Header | null {
  if (!b || b.length < 10) return null;
  if (b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return null; // "ID3"
  const major = b[3];
  if (major !== 3 && major !== 4) return null;
  if ((b[6] | b[7] | b[8] | b[9]) & 0x80) return null; // not syncsafe → corrupt
  return { major, flags: b[5], size: syncsafe(b, 6) };
}

/** Undo ID3 unsynchronisation: every 0xFF 0x00 becomes 0xFF. */
function unsync(b: Uint8Array): Uint8Array {
  const out = new Uint8Array(b.length);
  let j = 0;
  for (let i = 0; i < b.length; i++) {
    out[j++] = b[i];
    if (b[i] === 0xff && b[i + 1] === 0x00) i++;
  }
  return out.subarray(0, j);
}

function latin1(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
}

function utf16(b: Uint8Array, bigEndian: boolean): string {
  let s = '';
  for (let i = 0; i + 1 < b.length; i += 2) {
    s += String.fromCharCode(bigEndian ? (b[i] << 8) | b[i + 1] : b[i] | (b[i + 1] << 8));
  }
  return s;
}

function utf8(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; ) {
    const c = b[i++];
    let cp: number;
    if (c < 0x80) cp = c;
    else if (c >> 5 === 0x6) cp = ((c & 0x1f) << 6) | (b[i++] & 0x3f);
    else if (c >> 4 === 0xe) cp = ((c & 0x0f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f);
    else cp = ((c & 0x07) << 18) | ((b[i++] & 0x3f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f);
    s += String.fromCodePoint(cp);
  }
  return s;
}

/** Decode an ID3 text frame body: byte 0 is the encoding. */
export function decodeText(b: Uint8Array): string {
  if (b.length === 0) return '';
  const enc = b[0];
  let d = b.subarray(1);
  let s: string;
  if (enc === 1) {
    // UTF-16 with BOM
    if (d[0] === 0xfe && d[1] === 0xff) s = utf16(d.subarray(2), true);
    else if (d[0] === 0xff && d[1] === 0xfe) s = utf16(d.subarray(2), false);
    else s = utf16(d, false);
  } else if (enc === 2) s = utf16(d, true);
  else if (enc === 3) s = utf8(d);
  else s = latin1(d);
  return s.replace(/\u0000+$/, '').split('\u0000')[0].trim();
}

interface Frame {
  id: string;
  data: Uint8Array;
}

/** Walk frames in `b` (tag body or CHAP sub-frames). */
function* frames(b: Uint8Array, major: number): Generator<Frame> {
  let o = 0;
  while (o + 10 <= b.length) {
    if (b[o] === 0) return; // padding
    const id = latin1(b.subarray(o, o + 4));
    if (!/^[A-Z0-9]{4}$/.test(id)) return;
    const size = major === 4 ? syncsafe(b, o + 4) : u32(b, o + 4);
    const fmt = b[o + 9];
    const start = o + 10;
    const end = start + size;
    if (size <= 0 || end > b.length) return;
    let data = b.subarray(start, end);
    o = end;
    if (major === 4) {
      if (fmt & 0x0c) continue; // compressed / encrypted: skip
      if (fmt & 0x01) data = data.subarray(4); // data length indicator
      if (fmt & 0x02) data = unsync(data);
    } else if (fmt & 0xc0) {
      continue; // v2.3 compressed / encrypted: skip
    }
    yield { id, data };
  }
}

function parseChap(d: Uint8Array, major: number): RawChapter | null {
  const nul = d.indexOf(0);
  if (nul < 0 || nul + 17 > d.length) return null;
  const id = latin1(d.subarray(0, nul));
  const startMs = u32(d, nul + 1);
  const endMs = u32(d, nul + 5);
  let title: string | undefined;
  for (const f of frames(d.subarray(nul + 17), major)) {
    if (f.id === 'TIT2') title = decodeText(f.data) || undefined;
  }
  return { id, startMs, endMs, title };
}

/**
 * Parse chapters from the tag body (the bytes after the 10-byte header).
 * Never throws: malformed input returns what could be read.
 */
export function parseChapters(header: Id3Header, body: Uint8Array): RawChapter[] {
  try {
    let b = body.subarray(0, header.size);
    if (header.major === 3 && header.flags & 0x80) b = unsync(b);
    if (header.flags & 0x40) {
      // extended header
      const ext = header.major === 4 ? syncsafe(b, 0) : u32(b, 0) + 4;
      b = b.subarray(ext);
    }
    const out: RawChapter[] = [];
    for (const f of frames(b, header.major)) {
      if (f.id === 'CHAP') {
        const c = parseChap(f.data, header.major);
        if (c) out.push(c);
      }
    }
    return out;
  } catch {
    return [];
  }
}
