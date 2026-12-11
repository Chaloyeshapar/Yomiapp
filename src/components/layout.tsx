/** List or grid view, chosen per screen. */
import { Image } from 'expo-image';
import { AnimatedPressable, Text } from 'panelui-native';
import { memo, type ReactNode } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import { gridColumns, layoutOf, setLayout, type LayoutArea } from '../lib/layout';
import { prefsStore } from '../lib/store';
import { uiConfig } from '../lib/ui-config';
import { radius, useColors } from '../theme';
import { Icon, IconButton, type IconName } from './ui';

/** 1 in list view, otherwise as many cards as the screen has room for. */
export function useColumns(area: LayoutArea) {
  const layout = prefsStore.useSelector((p) => layoutOf(p, area));
  const { width } = useWindowDimensions();
  return gridColumns(layout, width);
}

/** The header button that switches the current screen. */
export function LayoutButton({ area, size }: { area: LayoutArea; size?: number }) {
  const grid = prefsStore.useSelector((p) => layoutOf(p, area) === 'grid');
  return (
    <IconButton
      size={size}
      icon={grid ? 'list-outline' : 'grid-outline'}
      label={grid ? 'Switch to list view' : 'Switch to grid view'}
      onPress={() => setLayout(area, grid ? 'list' : 'grid')}
    />
  );
}

/** A wrapping grid for the short lists that live inside a ScrollView. */
export function Cards({ children, flush }: { children: ReactNode; flush?: boolean }) {
  return <View style={[styles.cards, flush && { paddingHorizontal: 0 }]}>{children}</View>;
}

export const Card = memo(function Card({ columns, icon, iconColor, uri, thumb, title, subtitle, actions, onPress, onLongPress }: {
  columns: number; title: string; subtitle?: string; icon?: IconName; iconColor?: string;
  /** A video on this phone, whose frame can be shown for free. */
  uri?: string;
  thumb?: ReactNode; actions?: ReactNode; onPress?: () => void; onLongPress?: () => void;
}) {
  const colors = useColors();
  return (
    <View style={[styles.card, { width: `${100 / columns}%` }]}>
      <AnimatedPressable
        pressScale={uiConfig.enableMotionAnimations ? 0.975 : 1}
        accessibilityRole="button"
        accessibilityLabel={title}
        onPress={onPress}
        onLongPress={onLongPress}>
        {thumb ?? (
          <View style={[styles.thumb, { backgroundColor: colors.fill, borderColor: colors.border }]}>
            <Icon name={icon ?? 'film'} size={36} color={iconColor ?? colors.muted} />
            {/* Glide on Android renders a frame straight from the video file. */}
            {Platform.OS === 'android' && uri && /^(file|content):/.test(uri) && (
              <Image
                source={uri}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                recyclingKey={uri}
                decodeFormat="rgb"
                cachePolicy="memory-disk"
                transition={uiConfig.thumbnailTransitionMs}
              />
            )}
          </View>
        )}
        <Text numberOfLines={2} size="sm" weight="medium" className="pt-1.5">{title}</Text>
        {!!subtitle && <Text numberOfLines={1} size="xs" muted className="mt-0.5">{subtitle}</Text>}
      </AnimatedPressable>
      {actions ? <View style={styles.actions}>{actions}</View> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  cards: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 6 },
  card: { padding: 6 },
  thumb: { width: '100%', aspectRatio: 16 / 10, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
});
