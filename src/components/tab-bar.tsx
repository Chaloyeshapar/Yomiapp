import { BlurTargetView } from 'expo-blur';
import { AnimatedPressable } from 'panelui-native';
import { createRef, useSyncExternalStore, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { prefsStore } from '../lib/store';
import { uiConfig } from '../lib/ui-config';
import { radius, useColors } from '../theme';
import { Glass } from './glass';
import { Icon, type IconName } from './ui';

export const TAB_BAR_HEIGHT = uiConfig.tabBarHeight;

export type TabInfo = { name: string; title: string; icon: IconName; activeIcon: IconName };

// Each tab's content is the thing the floating bar blurs.
type Target = RefObject<ComponentRef<typeof View> | null>;
const targets = new Map<string, Target>();
const ready = new Set<string>();
const listeners = new Set<() => void>();
let version = 0;

function targetFor(name: string) {
  let ref = targets.get(name);
  if (!ref) targets.set(name, (ref = createRef<ComponentRef<typeof View>>()));
  return ref;
}

export function TabScene({ name, children }: { name: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <BlurTargetView
      ref={targetFor(name)}
      style={{ flex: 1, backgroundColor: colors.background }}
      onLayout={() => {
        if (ready.has(name)) return;
        ready.add(name);
        if (prefsStore.get().liquidGlass) {
          version++;
          listeners.forEach((l) => l());
        }
      }}>
      {children}
    </BlurTargetView>
  );
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function GlassTabBar({ tabs, current, onSelect }: {
  tabs: TabInfo[]; current: string; onSelect: (name: string) => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const liquidGlass = prefsStore.useSelector((p) => p.liquidGlass) && uiConfig.enableNativeGlassBlur;
  useSyncExternalStore(subscribe, () => version);
  // Android 11 and older cannot blur cheaply.
  const canBlur = liquidGlass && (Platform.OS !== 'android' || Number(Platform.Version) >= 31);
  const target = canBlur && ready.has(current) ? targetFor(current) : undefined;

  return (
    <View pointerEvents="box-none" style={[styles.root, { bottom: insets.bottom + 8 }]}>
      <Glass
        blurTarget={target}
        blurKey={target ? current : 'plain'}
        style={[
          styles.bar,
          !liquidGlass && {
            shadowColor: '#000',
            shadowOpacity: colors.dark ? 0.32 : 0.08,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 6 },
            elevation: 8,
          },
        ]}>
        {tabs.map((tab) => {
          const active = tab.name === current;
          const color = active ? colors.primary : colors.muted;
          return (
            <AnimatedPressable
              key={tab.name}
              pressScale={uiConfig.enableMotionAnimations ? 0.94 : 1}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={tab.title}
              onPress={() => onSelect(tab.name)}
              style={[styles.tab, active && { backgroundColor: colors.fill }]}>
              <Icon name={active ? tab.activeIcon : tab.icon} color={color} size={21} />
              <Text numberOfLines={1} style={{ color, fontSize: 10, fontWeight: active ? '700' : '500' }}>{tab.title}</Text>
            </AnimatedPressable>
          );
        })}
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 16 },
  bar: { flexDirection: 'row', height: TAB_BAR_HEIGHT, width: '100%', maxWidth: uiConfig.tabBarMaxWidth, borderRadius: radius.full, padding: 4 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: radius.full },
});
