import { StyleSheet, type TextStyle } from 'react-native';

// Black and grey, nothing else. Not pure black: a light grey glow at the top of every screen
// (components/Glow.tsx) fades into `bg` (D77).
export const c = {
  bg: '#0d0d0d',
  /** The glow's lightest grey, also every header's colour. Same value in scripts/make_glow.py. */
  glow: '#2c2c2c',
  // See-through whites, so cards sit on the glow instead of cutting dark holes in it.
  surface: 'rgba(255,255,255,0.06)',
  raised: 'rgba(255,255,255,0.10)',
  border: 'rgba(255,255,255,0.14)',
  /** Solid: sheets, pop-ups and the mini player, which lie over other content. */
  sheet: '#1f1f1f',
  bar: '#2a2a2a',
  text: '#e6e6e6',
  muted: '#9a9a9a',
  faint: '#717171',
  accent: '#cfcfcf',
  danger: '#b0b0b0',
};

/** Buttons, cards and panels. */
export const radius = 14;
/** Covers in grids and rows (D76). */
export const coverRadius = 12;
export const pad = 16;

/** The app's text sizes (D76). Anything new uses one of these. */
export const type = {
  screen: { color: c.text, fontSize: 28, fontWeight: '700' },
  title: { color: c.text, fontSize: 20, fontWeight: '700' },
  section: { color: c.text, fontSize: 18, fontWeight: '700' },
  body: { color: c.text, fontSize: 15 },
  card: { color: c.text, fontSize: 13, lineHeight: 18, fontWeight: '500' },
  sub: { color: c.muted, fontSize: 12 },
} satisfies Record<string, TextStyle>;

/** Every sheet that slides up from the bottom. */
export const sheet = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  panel: { backgroundColor: c.sheet, borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: 'hidden' },
});
