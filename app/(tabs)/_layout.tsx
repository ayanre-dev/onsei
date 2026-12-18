import { Tabs } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { browseTabPressed, homeTabPressed } from '../../src/components/browseTab';
import { GlowScreen } from '../../src/components/Glow';
import { Icon, type IconName } from '../../src/components/Icon';
import { MINI_PLAYER_SPACE, MiniPlayer } from '../../src/components/MiniPlayer';
import { usePlayer } from '../../src/player/state';
import { c, type } from '../../src/theme';
import { useT } from '../../src/i18n';

/** Set explicitly so the mini player can float exactly above it. */
const TAB_BAR_HEIGHT = 54;

const icon = (off: IconName, on: IconName) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <Icon name={focused ? on : off} size={23} color={focused ? c.text : c.faint} weight={focused ? 'semibold' : 'medium'} />;
  };
const homeIcon = icon('home', 'homeOn');
const searchIcon = icon('search', 'search');
const libraryIcon = icon('library', 'libraryOn');
const settingsIcon = icon('settings', 'settingsOn');

export default function TabsLayout() {
  const t = useT();
  const insets = useSafeAreaInsets();
  const showMini = usePlayer((s) => s.itemId != null);
  const tabBarHeight = TAB_BAR_HEIGHT + insets.bottom;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Tabs
        screenLayout={({ children }) => <GlowScreen>{children}</GlowScreen>}
        screenOptions={{
          headerStyle: { backgroundColor: c.glow },
          headerTintColor: c.text,
          headerTitleStyle: type.screen,
          headerTitleAlign: 'left',
          headerShadowVisible: false,
          // Room for the mini player so it never covers the end of a list.
          sceneStyle: { backgroundColor: c.bg, paddingBottom: showMini ? MINI_PLAYER_SPACE : 0 },
          tabBarStyle: { backgroundColor: c.bg, borderTopWidth: 0, height: tabBarHeight, paddingTop: 4 },
          tabBarActiveTintColor: c.text,
          tabBarInactiveTintColor: c.faint,
          tabBarLabelStyle: { fontSize: 10, fontWeight: '600' },
          tabBarLabelPosition: 'below-icon',
        }}
      >
        <Tabs.Screen
          name="index"
          options={{ title: t('tab.home'), tabBarIcon: homeIcon }}
          listeners={({ navigation }) => ({
            tabPress: () => {
              if (navigation.isFocused()) homeTabPressed();
            },
          })}
        />
        <Tabs.Screen
          name="browse"
          options={{ title: t('tab.browse'), tabBarIcon: searchIcon }}
          // From another tab: just switch (Browse keeps where it was). Already on Browse: go home.
          listeners={({ navigation }) => ({
            tabPress: () => {
              if (navigation.isFocused()) browseTabPressed();
            },
          })}
        />
        <Tabs.Screen name="library" options={{ title: t('tab.library'), tabBarIcon: libraryIcon }} />
        <Tabs.Screen name="settings" options={{ title: t('tab.settings'), tabBarIcon: settingsIcon }} />
      </Tabs>
      {showMini ? <MiniPlayer style={{ position: 'absolute', left: 8, right: 8, bottom: tabBarHeight + 4 }} /> : null}
    </View>
  );
}
