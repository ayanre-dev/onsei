import { StyleSheet, type TextStyle, type ViewStyle } from 'react-native';

// Black and grey, nothing else. Pure black behind everything; depth comes from a hair-thin
// see-through white outline (`line`) around covers, cards and bars, and from glass bars (D79).
export const c = {
  bg: '#000000',
  surface: 'rgba(255,255,255,0.07)',
  raised: 'rgba(255,255,255,0.12)',
  border: 'rgba(255,255,255,0.16)',
  /** The thin outline: on covers, cards, sheets and bars. */
  line: 'rgba(255,255,255,0.18)',
  /** Solid: sheets and pop-ups, which lie over other content. */
  sheet: '#161617',
  /** Bars on phones without glass (before iOS 26). */
  bar: '#1c1c1e',
  text: '#f2f2f2',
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

/** The thin outline for cards and panels. Covers draw it on top of the image (Thumb). */
export const outline = { borderWidth: StyleSheet.hairlineWidth, borderColor: c.line, borderCurve: 'continuous' } satisfies ViewStyle;

/** Every sheet that slides up from the bottom. */
export const sheet = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  panel: { ...outline, borderBottomWidth: 0, backgroundColor: c.sheet, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden' },
});
