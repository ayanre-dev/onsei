// Thumbnail censor maths (CLAUDE.md 5.6). Pure, so it can be tested without native modules.
// 0 % clear · 1–99 % a mosaic of square blocks (fewer, bigger blocks as it rises) ·
// 100 % no image at all (never downloaded). Peeking (long-press) shows it clear.

// ---- Frame shape ----------------------------------------------------------------------------

/** Width / height of the site's thumbnails (DLsite main images are 560×420; the site shows them at 190×142). */
export const THUMB_ASPECT = 4 / 3;

/**
 * Frames that follow an image's real shape stay between 3:4 (a bit tall) and 2:1 (wide), so an
 * odd image can never stretch the layout; anything outside is cropped to fit (contentFit cover).
 */
export function clampAspect(aspect: number, min = 0.75, max = 2): number {
  if (!Number.isFinite(aspect) || aspect <= 0) return THUMB_ASPECT;
  return Math.min(max, Math.max(min, aspect));
}

export type CensorLevel = { kind: 'none' } | { kind: 'clear' } | { kind: 'mosaic'; blocks: number };

/** Blocks across the thumbnail at 1 % and at 99 %. 50 % ≈ 7 blocks: unreadable unless you already know. */
export const MOSAIC_MAX_BLOCKS = 16;
export const MOSAIC_MIN_BLOCKS = 3;

export function censorLevel(pct: number, peeking = false): CensorLevel {
  if (peeking) return { kind: 'clear' };
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  if (p >= 100) return { kind: 'none' };
  if (p === 0) return { kind: 'clear' };
  const t = (p - 1) / 98; // 1 % → 0, 99 % → 1
  const blocks = Math.round(MOSAIC_MAX_BLOCKS * (MOSAIC_MIN_BLOCKS / MOSAIC_MAX_BLOCKS) ** t);
  return { kind: 'mosaic', blocks };
}

/** Blurhash components for a mosaic (max 9 per axis), following the image's aspect ratio. */
export function hashComponents(blocks: number, imageAspect: number): [number, number] {
  const cx = Math.max(1, Math.min(9, blocks));
  const a = imageAspect > 0 && Number.isFinite(imageAspect) ? imageAspect : 1;
  const cy = Math.max(1, Math.min(9, Math.round(cx / a)));
  return [cx, cy];
}

// ---- Blurhash decoding, sampled at block centres -------------------------------------------

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~';

function decode83(str: string): number {
  let value = 0;
  for (const ch of str) {
    const d = DIGITS.indexOf(ch);
    if (d < 0) throw new Error('bad blurhash');
    value = value * 83 + d;
  }
  return value;
}

const toLinear = (v: number) => {
  const x = v / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
};
const toSrgb = (v: number) => {
  const x = Math.max(0, Math.min(1, v));
  return Math.round(x <= 0.0031308 ? x * 12.92 * 255 : (1.055 * x ** (1 / 2.4) - 0.055) * 255);
};
const signPow = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;

/** Visible part of the image (0..1 on each axis), as with contentFit="cover". */
export interface Crop {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function coverCrop(imageAspect: number, boxAspect: number): Crop {
  if (!(imageAspect > 0) || !(boxAspect > 0)) return { x0: 0, y0: 0, x1: 1, y1: 1 };
  if (imageAspect > boxAspect) {
    const w = boxAspect / imageAspect;
    return { x0: (1 - w) / 2, y0: 0, x1: (1 + w) / 2, y1: 1 };
  }
  const h = imageAspect / boxAspect;
  return { x0: 0, y0: (1 - h) / 2, x1: 1, y1: (1 + h) / 2 };
}

/** rows × cols colours (`rgb(r,g,b)`), or null if the hash is malformed. */
export function mosaicColors(hash: string, cols: number, rows: number, crop: Crop = coverCrop(1, 1)): string[][] | null {
  try {
    if (hash.length < 6) return null;
    const size = decode83(hash[0]);
    const nx = (size % 9) + 1;
    const ny = Math.floor(size / 9) + 1;
    if (hash.length !== 4 + 2 * nx * ny) return null;
    const max = (decode83(hash[1]) + 1) / 166;

    const comps: [number, number, number][] = [];
    const dc = decode83(hash.slice(2, 6));
    comps.push([toLinear(dc >> 16), toLinear((dc >> 8) & 255), toLinear(dc & 255)]);
    for (let i = 1; i < nx * ny; i++) {
      const v = decode83(hash.slice(4 + i * 2, 6 + i * 2));
      const q = [Math.floor(v / 361), Math.floor(v / 19) % 19, v % 19];
      comps.push(q.map((n) => signPow((n - 9) / 9, 2) * max) as [number, number, number]);
    }

    const out: string[][] = [];
    for (let r = 0; r < rows; r++) {
      const v = crop.y0 + ((r + 0.5) / rows) * (crop.y1 - crop.y0);
      const row: string[] = [];
      for (let col = 0; col < cols; col++) {
        const u = crop.x0 + ((col + 0.5) / cols) * (crop.x1 - crop.x0);
        let R = 0;
        let G = 0;
        let B = 0;
        for (let j = 0; j < ny; j++) {
          for (let i = 0; i < nx; i++) {
            const basis = Math.cos(Math.PI * i * u) * Math.cos(Math.PI * j * v);
            const [cr, cg, cb] = comps[i + j * nx];
            R += cr * basis;
            G += cg * basis;
            B += cb * basis;
          }
        }
        row.push(`rgb(${toSrgb(R)},${toSrgb(G)},${toSrgb(B)})`);
      }
      out.push(row);
    }
    return out;
  } catch {
    return null;
  }
}
