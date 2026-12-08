// The only place a thumbnail is drawn (CLAUDE.md 5.6, D31).
// 0 % clear · 1–99 % blurred · 100 % no image at all (never downloaded) · long-press to peek.

import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { thumbHeaders } from '../store/catalog';
import { blurFor } from './censor';
import { useStore } from '../store/createStore';
import { settings } from '../store/settings';
import { c } from '../theme';


export function Thumb({
  uri,
  title,
  style,
  onPress,
}: {
  uri?: string;
  title: string;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
}) {
  const censor = useStore(settings, (s) => s.thumbCensor);
  const [peek, setPeek] = useState(false);
  const blur = blurFor(censor, peek);
  const letter = (title.trim()[0] ?? '?').toUpperCase();

  return (
    <Pressable
      style={[s.box, style]}
      onPress={onPress}
      onLongPress={() => uri && setPeek(true)}
      onPressOut={() => setPeek(false)}
      delayLongPress={250}
    >
      {uri && blur != null ? (
        <Image
          source={{ uri, headers: thumbHeaders() }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="disk"
          recyclingKey={uri}
          blurRadius={blur}
          transition={0}
        />
      ) : (
        <View style={s.tile}>
          <Text style={s.letter}>{letter}</Text>
        </View>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  box: { backgroundColor: c.raised, overflow: 'hidden' },
  tile: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: c.raised },
  letter: { color: c.faint, fontSize: 28, fontWeight: '600' },
});
