import { readFileSync } from 'fs';
import { join } from 'path';
import { decodeText, parseChapters, parseHeader } from '../id3';
import { normalizeChapters } from '../normalize';

const load = (name: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures', name)));

function chaptersOf(name: string) {
  const b = load(name);
  const h = parseHeader(b.subarray(0, 10));
  if (!h) return null;
  return parseChapters(h, b.subarray(10));
}

describe('ID3 chapter parser (fixtures made with mutagen)', () => {
  it.each(['v23-utf16.bin', 'v24-utf8.bin', 'v24-utf16be.bin'])('%s: reads 3 chapters with titles', (f) => {
    const ch = chaptersOf(f)!.sort((a, b) => a.startMs - b.startMs);
    expect(ch.map((c) => [c.startMs, c.endMs, c.title])).toEqual([
      [0, 60_000, 'Intro'],
      [60_000, 1_800_000, '第一章 はじまり'],
      [1_800_000, 3_600_000, 'Part Two'],
    ]);
  });

  it('v2.3 Latin-1, out of order → normalize sorts', () => {
    const ch = normalizeChapters(chaptersOf('v23-latin1-shuffled.bin')!);
    expect(ch).toEqual([
      { title: 'Chapter 0', start: 0 },
      { title: 'Chapter 1', start: 60 },
      { title: 'Chapter 2', start: 1800 },
    ]);
  });

  it('tag without CHAP → Full track', () => {
    expect(chaptersOf('no-chapters.bin')).toEqual([]);
    expect(normalizeChapters([])).toEqual([{ title: 'Full track', start: 0 }]);
  });

  it('no ID3 tag → header is null', () => {
    expect(parseHeader(load('no-tag.bin'))).toBeNull();
    expect(parseHeader(undefined)).toBeNull();
    expect(parseHeader(new Uint8Array(3))).toBeNull();
  });

  it('truncated tag never throws', () => {
    const b = load('truncated.bin');
    const h = parseHeader(b.subarray(0, 10))!;
    expect(h.size).toBeGreaterThan(b.length - 10);
    expect(() => parseChapters(h, b.subarray(10))).not.toThrow();
  });

  it('garbage body never throws', () => {
    const junk = new Uint8Array(500).map((_, i) => (i * 37) % 256);
    expect(() => parseChapters({ major: 4, flags: 0, size: 500 }, junk)).not.toThrow();
    expect(() => parseChapters({ major: 3, flags: 0xc0, size: 500 }, junk)).not.toThrow();
  });

  it('decodes all four text encodings', () => {
    expect(decodeText(new Uint8Array([0, 0x41, 0xe9, 0]))).toBe('Aé');
    expect(decodeText(new Uint8Array([1, 0xff, 0xfe, 0x41, 0, 0x42, 0]))).toBe('AB');
    expect(decodeText(new Uint8Array([2, 0x30, 0x42]))).toBe('あ');
    expect(decodeText(new Uint8Array([3, 0xe3, 0x81, 0x82, 0]))).toBe('あ');
  });
});

describe('normalizeChapters', () => {
  it('dedupes equal starts, clamps to duration, drops zero-length', () => {
    const out = normalizeChapters(
      [
        { id: 'a', startMs: 0, endMs: 10_000, title: 'A' },
        { id: 'b', startMs: 0, endMs: 10_000, title: 'dup' },
        { id: 'c', startMs: 50_000, endMs: 60_000, title: 'C' },
        { id: 'd', startMs: 999_000, endMs: 1_000_000, title: 'past end' },
      ],
      100,
    );
    expect(out).toEqual([
      { title: 'A', start: 0 },
      { title: 'C', start: 50 },
    ]);
  });
});
