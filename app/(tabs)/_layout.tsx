import { Tabs } from 'expo-router';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { browseTabPressed } from '../../src/components/browseTab';
import { MINI_PLAYER_HEIGHT, MiniPlayer } from '../../src/components/MiniPlayer';
import { usePlayer } from '../../src/player/state';
import { c } from '../../src/theme';
import { useT } from '../../src/i18n';

/** UIKit tab bar height; set explicitly so the mini player can sit exactly on top of it. */
const TAB_BAR_HEIGHT = 49;

const label = (text: string) =>
  function TabLabel({ focused }: { focused: boolean }) {
    return <Text style={{ color: focused ? c.text : c.faint, fontSize: 13, fontWeight: focused ? '600' : '400' }}>{text}</Text>;
  };

export default function TabsLayout() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const showMini = usePlayer((s) => s.itemId != null);
  const tabBarHeight = TAB_BAR_HEIGHT + insets.bottom;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Tabs
        screenOptions={{
          headerStyle: { backgroundColor: c.bg },
          headerTintColor: c.text,
          headerTitleStyle: { color: c.text },
          headerShadowVisible: false,
          // Room for the mini player so it never covers the end of a list.
          sceneStyle: { backgroundColor: c.bg, paddingBottom: showMini ? MINI_PLAYER_HEIGHT : 0 },
          tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.border, height: tabBarHeight },
          tabBarIconStyle: { display: 'none' },
          tabBarLabelPosition: 'beside-icon',
        }}
      >
        <Tabs.Screen
          name="index"
          options={{ title: t('tab.browse'), tabBarLabel: label(t('tab.browse')) }}
          // From another tab: just switch (Browse keeps where it was). Already on Browse: go home.
          listeners={({ navigation }) => ({
            tabPress: () => {
              if (navigation.isFocused()) browseTabPressed();
            },
          })}
        />
        <Tabs.Screen name="library" options={{ title: t('tab.library'), tabBarLabel: label(t('tab.library')) }} />
        <Tabs.Screen name="settings" options={{ title: t('tab.settings'), tabBarLabel: label(t('tab.settings')) }} />
      </Tabs>
      {showMini ? <MiniPlayer style={{ position: 'absolute', left: 0, right: 0, bottom: tabBarHeight }} /> : null}
    </View>
  );
}
