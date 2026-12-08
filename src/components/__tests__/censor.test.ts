import { blurFor, MAX_BLUR } from '../censor';

describe('thumbnail censor', () => {
  it('0 % is clear', () => expect(blurFor(0)).toBe(0));
  it('50 % is half the max blur', () => expect(blurFor(50)).toBe(Math.round(MAX_BLUR / 2)));
  it('99 % is still an image, nearly max blur', () => expect(blurFor(99)).toBe(Math.round(0.99 * MAX_BLUR)));
  it('100 % means no image at all (never downloaded)', () => expect(blurFor(100)).toBeNull());
  it('peeking shows it clear, even at 100 %', () => expect(blurFor(100, true)).toBe(0));
  it('clamps out-of-range values', () => {
    expect(blurFor(-10)).toBe(0);
    expect(blurFor(250)).toBeNull();
  });
});
