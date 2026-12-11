import { AnimatedPressable } from 'panelui-native';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glass } from '../components/glass';
import { Icon, type IconName } from '../components/ui';
import { usePlayerTone } from '../theme';

export function SidePanel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const tone = usePlayerTone();
  return (
    <View style={[StyleSheet.absoluteFill, styles.root]}>
      <Pressable accessibilityLabel="Close panel" style={{ flex: 1 }} onPress={onClose} />
      <Glass onMedia style={[styles.panel, { paddingTop: insets.top + 12, paddingRight: insets.right }]}>
        <Text style={[styles.title, { color: tone.fg }]}>{title}</Text>
        <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}>{children}</ScrollView>
      </Glass>
    </View>
  );
}

export function Option({ label, selected, onPress, icon }: { label: string; selected?: boolean; onPress: () => void; icon?: IconName }) {
  const tone = usePlayerTone();
  return (
    <AnimatedPressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={styles.option}>
      <Icon name={icon ?? (selected ? 'radio-button-on' : 'ellipse-outline')} color={tone.fg} size={20} />
      <Text numberOfLines={2} style={[styles.label, { color: tone.fg }, selected && { fontWeight: '700' }]}>{label}</Text>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row' },
  panel: { width: 300, maxWidth: '85%', borderTopLeftRadius: 28, borderBottomLeftRadius: 28 },
  title: { fontSize: 17, fontWeight: '700', paddingHorizontal: 16, paddingBottom: 10 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13 },
  label: { flex: 1 },
});
