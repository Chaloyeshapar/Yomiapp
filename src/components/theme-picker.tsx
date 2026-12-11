import { AnimatedPressable, Text } from 'panelui-native';
import { View } from 'react-native';

import { prefsStore, setPrefs, type Prefs } from '../lib/store';
import { uiConfig } from '../lib/ui-config';
import { useColors } from '../theme';
import { Icon, type IconName } from './ui';

const themes: { value: Prefs['theme']; label: string; icon: IconName; activeIcon: IconName }[] = [
  { value: 'system', label: 'System', icon: 'phone-portrait-outline', activeIcon: 'phone-portrait' },
  { value: 'light', label: 'Light', icon: 'sunny-outline', activeIcon: 'sunny' },
  { value: 'dark', label: 'Dark', icon: 'moon-outline', activeIcon: 'moon' },
];

/** One tap to switch theme. */
export function ThemePicker() {
  const colors = useColors();
  const current = prefsStore.useSelector((p) => p.theme);
  return (
    <View className="px-4 pt-4">
      <Text size="sm" weight="medium" muted className="px-1 pb-2">Theme</Text>
      <View className="flex-row gap-2" accessibilityRole="radiogroup">
        {themes.map((theme) => {
          const active = theme.value === current;
          return (
            <AnimatedPressable
              key={theme.value}
              pressScale={uiConfig.enableMotionAnimations ? 0.95 : 1}
              accessibilityRole="radio"
              accessibilityLabel={`${theme.label} theme`}
              accessibilityState={{ checked: active }}
              onPress={() => setPrefs({ theme: theme.value })}
              style={{
                flex: 1, alignItems: 'center', gap: 6, paddingVertical: 14, borderRadius: 16, borderWidth: 1.5,
                borderColor: active ? colors.primary : colors.border,
                backgroundColor: active ? colors.fill : colors.card,
              }}>
              <Icon name={active ? theme.activeIcon : theme.icon} size={24} color={active ? colors.primary : colors.muted} />
              <Text size="xs" weight={active ? 'bold' : 'medium'} muted={!active}>{theme.label}</Text>
            </AnimatedPressable>
          );
        })}
      </View>
    </View>
  );
}
