// Opening a work (D80): its cover grows into the work's page and shrinks back into place when you
// return. Apple's own zoom transition (iOS 18+); older phones get the normal slide. No request is
// made until the page is open, as before.
//   <WorkLink …><Card /></WorkLink>: Card gets `onPress` and wraps its cover in <ZoomFrom>.

import { Link } from 'expo-router';
import type { ReactElement, ReactNode } from 'react';
import { type GestureResponderEvent, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

export interface Opens {
  /** Given by WorkLink. */
  onPress?: (e: GestureResponderEvent) => void;
}

export function WorkLink({ url, title, thumb, children }: { url: string; title?: string; thumb?: string; children: ReactElement<Opens> }) {
  return (
    // What the card already shows (title, cover) goes along, so the page isn't empty while it loads.
    <Link href={{ pathname: '/item', params: { url, ...(title ? { title } : {}), ...(thumb ? { thumb } : {}) } }} push asChild>
      {children}
    </Link>
  );
}

/** The part of the card the page grows out of. Only inside a WorkLink. */
export function ZoomFrom({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return (
    <Link.AppleZoom>
      <View style={StyleSheet.flatten(style)} collapsable={false}>
        {children}
      </View>
    </Link.AppleZoom>
  );
}
