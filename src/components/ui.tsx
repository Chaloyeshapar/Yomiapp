import Ionicons from '@expo/vector-icons/Ionicons';
import { Children, useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import {
  Animated, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput,
  useWindowDimensions, View, type StyleProp, type TextInputProps, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, spacing, useColors } from '../theme';
import { Glass } from './glass';

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color?: string }) {
  const colors = useColors();
  return <Ionicons name={name} size={size} color={color ?? colors.text} />;
}

export function IconButton({ icon, label, onPress, color, size = 22, style, disabled }: {
  icon: IconName; label: string; onPress: () => void; color?: string; size?: number;
  style?: StyleProp<ViewStyle>; disabled?: boolean;
}) {
  const colors = useColors();
  const box = size * 2;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={Math.max(0, (44 - box) / 2)}
      style={({ pressed }) => [
        { width: box, height: box, alignItems: 'center', justifyContent: 'center' },
        style,
        { opacity: disabled ? 0.35 : pressed ? 0.5 : 1 },
      ]}>
      <Icon name={icon} size={size} color={color ?? colors.primary} />
    </Pressable>
  );
}

export function Row({ icon, iconColor, title, subtitle, right, onPress, onLongPress, selected, left, chevron }: {
  icon?: IconName; iconColor?: string; title: string; subtitle?: string; right?: ReactNode; left?: ReactNode;
  onPress?: () => void; onLongPress?: () => void; selected?: boolean; chevron?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityState={{ selected }}
      style={({ pressed }) => [styles.row, (selected || (pressed && !!onPress)) && { backgroundColor: colors.fill }]}>
      {left ??
        (icon ? (
          <View style={[styles.iconTile, { backgroundColor: colors.fill }]}>
            <Icon name={icon} size={18} color={iconColor ?? colors.primary} />
          </View>
        ) : null)}
      <View style={{ flex: 1 }}>
        <Text numberOfLines={2} style={{ color: colors.text, fontSize: 16 }}>{title}</Text>
        {subtitle ? <Text numberOfLines={2} style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>{subtitle}</Text> : null}
      </View>
      {right}
      {chevron && <Icon name="chevron-forward" size={18} color={colors.muted} />}
    </Pressable>
  );
}

/** An iOS inset grouped section. */
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  const colors = useColors();
  const items = Children.toArray(children);
  if (!items.length) return null;
  return (
    <View style={{ paddingHorizontal: spacing.md, paddingTop: title ? 0 : spacing.md }}>
      {title ? <SectionTitle>{title}</SectionTitle> : null}
      <View style={[styles.group, { backgroundColor: colors.surface }, !colors.dark && { borderWidth: 1, borderColor: colors.border }]}>
        {items.map((child, i) => (
          <View key={i}>
            {i > 0 && <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: spacing.md }} />}
            {child}
          </View>
        ))}
      </View>
    </View>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: () => void; label: string }) {
  const colors = useColors();
  const [position] = useState(() => new Animated.Value(value ? 1 : 0));
  useEffect(() => {
    Animated.spring(position, { toValue: value ? 1 : 0, useNativeDriver: true, bounciness: 4, speed: 20 }).start();
  }, [value, position]);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      onPress={onChange}
      hitSlop={8}
      style={[styles.track, { backgroundColor: value ? colors.primary : colors.fill }]}>
      <Animated.View style={[styles.knob, { transform: [{ translateX: position.interpolate({ inputRange: [0, 1], outputRange: [0, 20] }) }] }]} />
    </Pressable>
  );
}

export function SectionTitle({ children }: { children: string }) {
  const colors = useColors();
  return <Text style={[styles.section, { color: colors.muted }]}>{children}</Text>;
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.chip, { backgroundColor: active ? colors.primary : colors.fill }]}>
      <Text style={{ color: active ? colors.onPrimary : colors.text, fontSize: 14, fontWeight: '500' }}>{label}</Text>
    </Pressable>
  );
}

export function Button({ label, onPress, quiet }: { label: string; onPress: () => void; quiet?: boolean }) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: quiet ? colors.fill : colors.primary, opacity: pressed ? 0.7 : 1 }]}>
      <Text style={{ color: quiet ? colors.text : colors.onPrimary, fontWeight: '600', fontSize: 16 }}>{label}</Text>
    </Pressable>
  );
}

export function Empty({ icon, title, detail, children }: { icon: IconName; title: string; detail?: string; children?: ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.empty}>
      <Icon name={icon} size={56} color={colors.muted} />
      <Text style={{ color: colors.text, fontSize: 20, fontWeight: '700', textAlign: 'center' }}>{title}</Text>
      {detail ? <Text style={{ color: colors.muted, textAlign: 'center', fontSize: 15 }}>{detail}</Text> : null}
      {children}
    </View>
  );
}

export function Sheet({ visible, title, onClose, children }: {
  visible: boolean; title: string; onClose: () => void; children: ReactNode;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={styles.sheetRoot}>
        <Pressable accessibilityLabel="Close" style={styles.backdrop} onPress={onClose} />
        <Glass style={[styles.sheet, { maxHeight: height * 0.85, paddingBottom: insets.bottom + 12 }]}>
          <View style={[styles.grabber, { backgroundColor: colors.fill }]} />
          <Text style={[styles.sheetTitle, { color: colors.text }]}>{title}</Text>
          <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </Glass>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Field(props: TextInputProps & { label: string }) {
  const colors = useColors();
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 6, gap: 6 }}>
      <Text style={{ color: colors.muted, fontSize: 13 }}>{props.label}</Text>
      <TextInput
        autoCapitalize="none"
        autoCorrect={false}
        placeholderTextColor={colors.muted}
        accessibilityLabel={props.label}
        {...props}
        style={[styles.input, { color: colors.text, backgroundColor: colors.fill }]}
      />
    </View>
  );
}

type PromptProps = {
  title: string; label: string; confirm: string; initial?: string;
  onClose: () => void; onSubmit: (value: string) => void;
};

/** A one-field dialog. Mount it only while it is needed. */
export function Prompt({ title, label, confirm, initial = '', onClose, onSubmit }: PromptProps) {
  const [value, setValue] = useState(initial);
  const submit = () => {
    if (!value.trim()) return;
    onClose();
    onSubmit(value.trim());
  };
  return (
    <Sheet visible title={title} onClose={onClose}>
      <Field label={label} value={value} onChangeText={setValue} onSubmitEditing={submit} autoFocus />
      <View style={styles.actions}>
        <Button label="Cancel" quiet onPress={onClose} />
        <Button label={confirm} onPress={submit} />
      </View>
    </Sheet>
  );
}

export function Fab({ icon, label, onPress, bottom = 20 }: { icon: IconName; label: string; onPress: () => void; bottom?: number }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.fab, { bottom: bottom + insets.bottom }]}>
      <Glass style={styles.fabGlass}>
        <Icon name={icon} size={26} color={colors.primary} />
      </Glass>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11, minHeight: 52 },
  iconTile: { width: 30, height: 30, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  group: { borderRadius: radius.md, borderCurve: 'continuous', overflow: 'hidden' },
  track: { width: 51, height: 31, borderRadius: radius.full, padding: 2 },
  knob: { width: 27, height: 27, borderRadius: radius.full, backgroundColor: '#fff', boxShadow: '0 2px 4px rgba(0,0,0,0.25)' },
  section: { fontSize: 13, textTransform: 'uppercase', paddingHorizontal: 16, paddingTop: 22, paddingBottom: 7 },
  chip: { borderRadius: radius.full, paddingHorizontal: 15, paddingVertical: 8 },
  button: { borderRadius: radius.md, borderCurve: 'continuous', paddingHorizontal: 22, paddingVertical: 12, alignItems: 'center' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: '#0006' },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, width: '100%', maxWidth: 640, alignSelf: 'center' },
  grabber: { width: 36, height: 5, borderRadius: 3, alignSelf: 'center', marginTop: 8 },
  sheetTitle: { fontSize: 20, fontWeight: '700', paddingHorizontal: 16, paddingVertical: 12 },
  input: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, padding: 16 },
  fab: { position: 'absolute', right: 20 },
  fabGlass: { width: 58, height: 58, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
});
