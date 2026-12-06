import { Tabs } from 'expo-router/js-tabs';

import { GlassTabBar, TabScene, type TabInfo } from '../../components/tab-bar';
import { prefsStore } from '../../lib/store';
import { useColors } from '../../theme';

const all: TabInfo[] = [
  { name: 'index', title: 'Videos', icon: 'film-outline', activeIcon: 'film' },
  { name: 'playlists', title: 'Playlists', icon: 'list-outline', activeIcon: 'list' },
  { name: 'downloads', title: 'Downloads', icon: 'download-outline', activeIcon: 'download' },
  { name: 'network', title: 'Network', icon: 'cloud-outline', activeIcon: 'cloud' },
  { name: 'more', title: 'More', icon: 'ellipsis-horizontal-circle-outline', activeIcon: 'ellipsis-horizontal-circle' },
];

export default function TabLayout() {
  const colors = useColors();
  const showPlaylists = prefsStore.useSelector((p) => p.showPlaylists);
  const downloadsButton = prefsStore.useSelector((p) => p.downloadsButton);
  // The Downloads screen stays a route either way; only its place in the bar changes.
  const shown = all.filter((t) => (showPlaylists || t.name !== 'playlists') && (downloadsButton !== 'home' || t.name !== 'downloads'));

  return (
    <Tabs
      screenLayout={({ route, children }) => <TabScene name={route.name}>{children}</TabScene>}
      tabBar={({ state, emitter, navigateToTab }) => (
        <GlassTabBar
          tabs={shown}
          current={state.routes[state.index].name}
          onSelect={(name) => {
            const route = state.routes.find((r) => r.name === name);
            if (!route) return;
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (route !== state.routes[state.index] && !event.defaultPrevented) navigateToTab(route.key);
          }}
        />
      )}
      screenOptions={{
        headerShadowVisible: false,
        headerTitleAlign: 'left',
        headerStyle: { backgroundColor: colors.background },
        headerTitleStyle: { fontSize: 30, fontWeight: '800', color: colors.text },
      }}>
      {all.map((tab) => (
        <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title }} />
      ))}
    </Tabs>
  );
}
