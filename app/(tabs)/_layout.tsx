import { Tabs } from 'expo-router';
import { View } from 'react-native';
import { browseTabPressed, homeTabPressed } from '../../src/components/browseTab';
import { Icon, type IconName } from '../../src/components/Icon';
import { TabBar } from '../../src/components/TabBar';
import { c, type } from '../../src/theme';
import { useT } from '../../src/i18n';

const icon = (off: IconName, on: IconName) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <Icon name={focused ? on : off} size={22} color={focused ? c.text : c.muted} weight={focused ? 'semibold' : 'medium'} />;
  };
const homeIcon = icon('home', 'homeOn');
const searchIcon = icon('search', 'search');
const libraryIcon = icon('library', 'libraryOn');
const settingsIcon = icon('settings', 'settingsOn');

export default function TabsLayout() {
  const t = useT();

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Tabs
        tabBar={(props) => <TabBar {...props} />}
        screenOptions={{
          headerStyle: { backgroundColor: c.bg },
          headerTintColor: c.text,
          headerTitleStyle: type.screen,
          headerTitleAlign: 'left',
          headerShadowVisible: false,
          sceneStyle: { backgroundColor: c.bg },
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
    </View>
  );
}
