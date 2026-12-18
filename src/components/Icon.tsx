// Every icon in the app (D76): Apple's SF Symbols, drawn by iOS itself. No image files, no requests.

import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { c } from '../theme';

const NAMES = {
  home: 'house',
  homeOn: 'house.fill',
  search: 'magnifyingglass',
  library: 'square.stack',
  libraryOn: 'square.stack.fill',
  settings: 'gearshape',
  settingsOn: 'gearshape.fill',
  play: 'play.fill',
  pause: 'pause.fill',
  next: 'forward.end.fill',
  previous: 'backward.end.fill',
  back15: 'gobackward.15',
  forward30: 'goforward.30',
  sleepOn: 'moon.fill',
  tracks: 'list.bullet',
  save: 'bookmark',
  saved: 'bookmark.fill',
  star: 'star',
  starOn: 'star.fill',
  playing: 'waveform',
  chevron: 'chevron.right',
  down: 'chevron.down',
  plus: 'plus',
  minus: 'minus',
  close: 'xmark',
  work: 'info.circle',
  more: 'ellipsis',
  retry: 'arrow.clockwise',
} as const satisfies Record<string, SymbolViewProps['name']>;

export type IconName = keyof typeof NAMES;

export function Icon({
  name,
  size = 22,
  color = c.text,
  weight = 'medium',
}: {
  name: IconName;
  size?: number;
  color?: string;
  weight?: 'regular' | 'medium' | 'semibold' | 'bold';
}) {
  // Touches belong to the button around the icon.
  return <SymbolView name={NAMES[name]} size={size} tintColor={color} weight={weight} pointerEvents="none" />;
}
