import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { c } from '../../src/theme';

const label = (text: string) =>
  function TabLabel({ focused }: { focused: boolean }) {
    return <Text style={{ color: focused ? c.text : c.faint, fontSize: 13, fontWeight: focused ? '600' : '400' }}>{text}</Text>;
  };

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: c.bg },
        headerTintColor: c.text,
        headerTitleStyle: { color: c.text },
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: c.bg },
        tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.border },
        tabBarIconStyle: { display: 'none' },
        tabBarLabelPosition: 'beside-icon',
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Browse', tabBarLabel: label('Browse') }} />
      <Tabs.Screen name="library" options={{ title: 'Library', tabBarLabel: label('Library') }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarLabel: label('Settings') }} />
    </Tabs>
  );
}
