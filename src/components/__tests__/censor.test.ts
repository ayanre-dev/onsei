import { censorLevel, clampAspect, THUMB_ASPECT, coverCrop, hashComponents, mosaicColors, MOSAIC_MAX_BLOCKS, MOSAIC_MIN_BLOCKS } from '../censor';

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~';
const enc83 = (value: number, length: number) => {
  let s = '';
  for (let i = 1; i <= length; i++) s += DIGITS[Math.floor(value / 83 ** (length - i)) % 83];
  return s;
};

describe('thumbnail censor levels', () => {
  it('0 % is clear', () => expect(censorLevel(0)).toEqual({ kind: 'clear' }));
  it('100 % means no image at all (never downloaded)', () => expect(censorLevel(100)).toEqual({ kind: 'none' }));
  it('peeking shows it clear, even at 100 %', () => expect(censorLevel(100, true)).toEqual({ kind: 'clear' }));
  it('1 % and 99 % are the finest and coarsest mosaics', () => {
    expect(censorLevel(1)).toEqual({ kind: 'mosaic', blocks: MOSAIC_MAX_BLOCKS });
    expect(censorLevel(99)).toEqual({ kind: 'mosaic', blocks: MOSAIC_MIN_BLOCKS });
  });
  it('50 % is a coarse mosaic (about 7 blocks across)', () => expect(censorLevel(50)).toEqual({ kind: 'mosaic', blocks: 7 }));
  it('blocks never increase as the setting rises', () => {
    let prev = Infinity;
    for (let p = 1; p < 100; p++) {
      const l = censorLevel(p);
      if (l.kind !== 'mosaic') throw new Error(`expected mosaic at ${p}`);
      expect(l.blocks).toBeLessThanOrEqual(prev);
      prev = l.blocks;
    }
  });
  it('clamps out-of-range values', () => {
    expect(censorLevel(-10)).toEqual({ kind: 'clear' });
    expect(censorLevel(250)).toEqual({ kind: 'none' });
  });
});

describe('mosaic', () => {
  it('hash components follow the aspect ratio and stay within 1..9', () => {
    expect(hashComponents(16, 1)).toEqual([9, 9]);
    expect(hashComponents(4, 2)).toEqual([4, 2]);
    expect(hashComponents(3, 0.5)).toEqual([3, 6]);
    expect(hashComponents(3, NaN)).toEqual([3, 3]);
  });

  it('a flat-colour hash gives the same colour in every block', () => {
    const hash = `0${enc83(0, 1)}${enc83(0xff0000, 4)}`;
    const grid = mosaicColors(hash, 4, 3);
    expect(grid).toHaveLength(3);
    expect(grid!.every((row) => row.length === 4 && row.every((c) => c === 'rgb(255,0,0)'))).toBe(true);
  });

  it('a left-to-right gradient differs between the left and right blocks', () => {
    // 2×1 components: DC grey + one horizontal AC term.
    const hash = `${enc83(1, 1)}${enc83(82, 1)}${enc83(0x808080, 4)}${enc83(18 * 361 + 18 * 19 + 18, 2)}`;
    const [row] = mosaicColors(hash, 2, 1)!;
    expect(row[0]).not.toBe(row[1]);
  });

  it('malformed hashes give null instead of throwing', () => {
    expect(mosaicColors('', 2, 2)).toBeNull();
    expect(mosaicColors('LEHV6nWB2yk8', 2, 2)).toBeNull(); // wrong length for its size flag
    expect(mosaicColors('0!!!!!', 2, 2)).toBeNull();
  });

  it('cover crop keeps the centre of a wide image in a square box', () => {
    expect(coverCrop(2, 1)).toEqual({ x0: 0.25, y0: 0, x1: 0.75, y1: 1 });
    expect(coverCrop(0.5, 1)).toEqual({ x0: 0, y0: 0.25, x1: 1, y1: 0.75 });
  });
});

describe('thumbnail frame', () => {
  it('keeps normal 4:3 images as they are', () => expect(clampAspect(560 / 420)).toBeCloseTo(4 / 3));
  it('caps very tall and very wide images', () => {
    expect(clampAspect(1 / 20)).toBe(0.75);
    expect(clampAspect(10)).toBe(2);
  });
  it('falls back to 4:3 for broken sizes', () => {
    expect(clampAspect(0)).toBe(THUMB_ASPECT);
    expect(clampAspect(NaN)).toBe(THUMB_ASPECT);
    expect(clampAspect(Infinity)).toBe(THUMB_ASPECT);
  });
});
