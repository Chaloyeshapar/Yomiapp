import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AnimatedPressable,
  BottomSheet,
  Button as PanelButton,
  Chip as PanelChip,
  EmptyState,
  Fab as PanelFab,
  Frame,
  Input,
  Separator,
  Switch,
  Text as PanelText,
} from 'panelui-native';
import {
  Children, createContext, memo, useCallback, useContext, useEffect, useRef, useState,
  type ComponentProps, type ComponentRef, type ReactNode,
} from 'react';
import {
  Keyboard, Platform, TextInput, useWindowDimensions, View,
  type StyleProp, type TextInputProps, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { parse, SvgAst } from 'react-native-svg';

import { reconcileText } from '../lib/controlled-text';
import { handIcons } from '../lib/hand-icons';
import { prefsStore } from '../lib/store';
import { uiConfig } from '../lib/ui-config';
import { useKeyboardHeight } from '../lib/use-keyboard-height';
import { useColors } from '../theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

/** Icons in either style: hand-drawn (the default) or the classic outline set. */
// Each icon is read once per colour, then reused: lists draw hundreds of them while scrolling.
const iconShapes = new Map<string, ReturnType<typeof parse>>();

function handShape(name: string, tint: string) {
  const key = `${name}|${tint}`;
  let shape = iconShapes.get(key);
  if (shape === undefined) {
    const body = handIcons[name]?.replaceAll('currentColor', tint);
    shape = body ? parse(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body}</svg>`) : null;
    iconShapes.set(key, shape);
  }
  return shape;
}

export const Icon = memo(function Icon({ name, size = 24, color }: { name: IconName; size?: number; color?: string }) {
  const colors = useColors();
  const style = prefsStore.useSelector((p) => p.iconStyle);
  const tint = color ?? colors.text;
  const shape = style === 'hand' ? handShape(name, tint) : null;
  if (!shape) return <Ionicons name={name} size={size} color={tint} />;
  return <SvgAst ast={shape} override={{ width: size, height: size }} />;
});

export function IconButton({ icon, label, onPress, color, size = 22, style, disabled }: {
  icon: IconName; label: string; onPress: () => void; color?: string; size?: number;
  style?: StyleProp<ViewStyle>; disabled?: boolean;
}) {
  const colors = useColors();
  const box = size * 2;
  return (
    <AnimatedPressable
      pressScale={uiConfig.enableMotionAnimations ? 0.92 : 1}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={Math.max(0, (44 - box) / 2)}
      style={[
        { width: box, height: box, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : 1 },
        style,
      ]}>
      <Icon name={icon} size={size} color={color ?? colors.primary} />
    </AnimatedPressable>
  );
}

export function Row({ icon, iconColor, title, subtitle, right, onPress, onLongPress, selected, left, chevron }: {
  icon?: IconName; iconColor?: string; title: string; subtitle?: string; right?: ReactNode; left?: ReactNode;
  onPress?: () => void; onLongPress?: () => void; selected?: boolean; chevron?: boolean;
}) {
  const colors = useColors();
  return (
    <Frame.Row
      onPress={onPress}
      onLongPress={onLongPress}
      chevron={chevron}
      accessibilityState={{ selected }}
      className={selected ? 'bg-accent' : undefined}>
      {left ? (
        <Frame.Media>{left}</Frame.Media>
      ) : icon ? (
        <Frame.Media>
          <View className="h-8 w-8 items-center justify-center rounded-lg bg-muted">
            <Icon name={icon} size={18} color={iconColor ?? colors.primary} />
          </View>
        </Frame.Media>
      ) : null}
      <Frame.Content>
        <Frame.Title numberOfLines={2} className="text-[15px]">{title}</Frame.Title>
        {subtitle ? <Frame.Description numberOfLines={2}>{subtitle}</Frame.Description> : null}
      </Frame.Content>
      {right ? <Frame.Actions>{right}</Frame.Actions> : null}
    </Frame.Row>
  );
}

/** A grouped section styled with PanelUI Frame. */
export function Group({ title, children }: { title?: string; children: ReactNode }) {
  const items = Children.toArray(children);
  if (!items.length) return null;
  return (
    <View className={title ? 'px-4 pt-3' : 'px-4 pt-4'}>
      <Frame variant="default">
        {title ? (
          <Frame.Header>
            <Frame.Title>{title}</Frame.Title>
          </Frame.Header>
        ) : null}
        <Frame.Panel dividers={false} className={!title ? 'rounded-t-none border-t-0' : undefined}>
          {items.map((child, i) => (
            <View key={i}>
              {i > 0 && <Separator />}
              {child}
            </View>
          ))}
        </Frame.Panel>
      </Frame>
    </View>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: () => void; label: string }) {
  return <Switch value={value} onValueChange={() => onChange()} label={label} />;
}

export function SectionTitle({ children }: { children: string }) {
  return (
    <PanelText size="xs" weight="medium" muted className="px-4 pb-2 pt-5 uppercase tracking-wider">
      {children}
    </PanelText>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  return (
    <PanelChip
      selected={active}
      size="lg"
      className={active ? 'border-primary bg-primary' : undefined}
      labelClassName={active ? 'text-primary-foreground' : undefined}
      onPress={onPress}>
      {label}
    </PanelChip>
  );
}

export function Button({ label, onPress, quiet }: { label: string; onPress: () => void; quiet?: boolean }) {
  return (
    <PanelButton variant={quiet ? 'secondary' : 'primary'} onPress={onPress}>
      {label}
    </PanelButton>
  );
}

export function Empty({ icon, title, detail, children }: { icon: IconName; title: string; detail?: string; children?: ReactNode }) {
  const colors = useColors();
  return (
    <EmptyState>
      <EmptyState.Header>
        <EmptyState.Media variant="icon">
          <Icon name={icon} size={22} color={colors.text} />
        </EmptyState.Media>
        <EmptyState.Title>{title}</EmptyState.Title>
        {detail ? <EmptyState.Description>{detail}</EmptyState.Description> : null}
      </EmptyState.Header>
      {children ? <EmptyState.Content>{children}</EmptyState.Content> : null}
    </EmptyState>
  );
}

/** Lets a field tell the sheet around it to scroll the field into view. */
const SheetContext = createContext<{ reveal: () => void } | null>(null);

/** How long a sheet takes to slide up; the keyboard will not open for a field still moving. */
const SHEET_SETTLE_MS = 350;

export function Sheet({ visible, title, onClose, children }: {
  visible: boolean; title: string; onClose: () => void; children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const keyboard = useKeyboardHeight();
  // Android reports the keyboard without the navigation bar underneath it.
  const lift = visible && keyboard > 0 ? keyboard + (Platform.OS === 'android' ? insets.bottom : 0) : 0;
  const scroll = useRef<ComponentRef<typeof BottomSheet.Body>>(null);
  const content = useRef<ComponentRef<typeof View>>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const reveal = useCallback(() => {
    clearTimeout(timer.current);
    // After the sheet has been laid out at its new height.
    timer.current = setTimeout(() => {
      const input = TextInput.State.currentlyFocusedInput?.();
      if (!input || !content.current) return;
      input.measureLayout(
        content.current,
        (_x, y) => scroll.current?.scrollTo({ y: Math.max(0, y - 16), animated: true }),
        () => {},
      );
    }, 80);
  }, []);

  useEffect(() => {
    if (lift) reveal();
  }, [lift, reveal]);
  useEffect(() => () => {
    clearTimeout(timer.current);
    Keyboard.dismiss();
  }, []);

  return (
    <BottomSheet open={visible} onOpenChange={(open) => { if (!open) { Keyboard.dismiss(); onClose(); } }}>
      <BottomSheet.Content
        className="px-0"
        // Sits on top of the keyboard, and only as tall as the room left above it.
        style={lift ? { marginBottom: lift, paddingBottom: 8, maxHeight: screenHeight - insets.top - 8 - lift } : undefined}>
        <BottomSheet.Header title={title} className="px-4 pe-14" />
        <BottomSheet.Body ref={scroll} keyboardShouldPersistTaps="handled">
          {/* Provided here because the sheet's content is drawn through a portal. */}
          <SheetContext.Provider value={{ reveal }}>
            <View ref={content} collapsable={false}>{children}</View>
          </SheetContext.Provider>
        </BottomSheet.Body>
      </BottomSheet.Content>
    </BottomSheet>
  );
}

export function Field({ value, onChangeText, onFocus, autoFocus, ...props }: TextInputProps & { label: string }) {
  const sheet = useContext(SheetContext);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [text, setText] = useState(value);
  const pending = useRef<string[]>([]);

  useEffect(() => {
    if (value === undefined) return;
    const next = reconcileText(pending.current, value);
    pending.current = next.pending;
    if (next.adopt) setText(value);
  }, [value]);

  // In a sheet, focus once it has arrived, or Android may not open the keyboard.
  useEffect(() => {
    if (!sheet || !autoFocus) return;
    const timer = setTimeout(() => input.current?.focus(), SHEET_SETTLE_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <Input
      ref={input}
      variant="filled"
      autoCapitalize="none"
      autoCorrect={false}
      accessibilityLabel={props.label}
      containerClassName="px-4 py-1.5"
      {...props}
      value={value === undefined ? undefined : text}
      autoFocus={sheet ? false : autoFocus}
      onFocus={(e) => {
        sheet?.reveal();
        onFocus?.(e);
      }}
      onChangeText={(next) => {
        pending.current.push(next);
        setText(next);
        onChangeText?.(next);
      }}
    />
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
      <View className="flex-row justify-end gap-2.5 p-4">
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
    <PanelFab
      placement="bottom-right"
      offset={20}
      style={{ bottom: bottom + insets.bottom }}
      accessibilityLabel={label}
      icon={<Icon name={icon} size={24} color={colors.onPrimary} />}
      onPress={onPress}
    />
  );
}
