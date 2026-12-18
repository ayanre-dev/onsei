// The floating glass tab bar (D79). Lists scroll under it; `useBottomSpace` leaves room at their end.

import type { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { c } from '../theme';
import { BAR_SIDE, TAB_BAR_HEIGHT, edgeGap } from './dock';
import { Glass } from './Glass';

type Props = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

export function TabBar({ state, descriptors, emitter, navigateToTab, insets }: Props) {
  return (
    <View style={[s.bar, { bottom: edgeGap(insets.bottom) }]}>
      <Glass radius={TAB_BAR_HEIGHT / 2} />
      {state.routes.map((route, i) => {
        const { options } = descriptors[route.key];
        const focused = state.index === i;
        const color = focused ? c.text : c.muted;
        const onPress = () => {
          const e = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !e.defaultPrevented) navigateToTab(route.key);
        };
        return (
          <Pressable
            key={route.key}
            style={s.tab}
            onPress={onPress}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={options.title}
          >
            {focused ? <View style={s.on} /> : null}
            {options.tabBarIcon?.({ focused, color, size: 22 })}
            <Text style={[s.label, { color }]} numberOfLines={1}>
              {options.title}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { position: 'absolute', left: BAR_SIDE, right: BAR_SIDE, height: TAB_BAR_HEIGHT, flexDirection: 'row', paddingHorizontal: 4 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  on: { position: 'absolute', left: 2, right: 2, top: 4, bottom: 4, borderRadius: 25, backgroundColor: c.raised },
  label: { fontSize: 10, fontWeight: '600' },
});
