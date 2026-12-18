import type { TextStyle } from 'react-native';

// Black and grey, nothing else.
export const c = {
  bg: '#000000',
  surface: '#0e0e0e',
  raised: '#181818',
  border: '#262626',
  text: '#e6e6e6',
  muted: '#8a8a8a',
  faint: '#555555',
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
  body: { color: c.text, fontSize: 15 },
  card: { color: c.text, fontSize: 13, lineHeight: 18, fontWeight: '500' },
  sub: { color: c.muted, fontSize: 12 },
} satisfies Record<string, TextStyle>;
