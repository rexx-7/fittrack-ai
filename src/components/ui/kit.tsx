import { useRouter } from 'expo-router';
import React from 'react';
import {
  ScrollView,
  StyleProp,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Pressable, TouchableOpacity } from './Haptic';

import { glass } from '../../constants/glassTheme';
import { palette, themedStyles } from '../../constants/themes';

/** Tone colours used for insights, deltas and status chips. */
export const TONE = {
  good: '#34D399',
  tip: '#38BDF8',
  warn: '#FBBF24',
  bad: '#F87171',
  muted: '#858B99',
} as const;

export type Tone = keyof typeof TONE;

/** Standard page: scrolling, back button, eyebrow, big title. */
export function Screen({
  title,
  subtitle,
  eyebrow = 'FITTRACK AI',
  back = true,
  scrollEnabled = true,
  children,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  back?: boolean;
  /** Turn off while dragging something (like a map) inside the page. */
  scrollEnabled?: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.navigate('/');
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      scrollEnabled={scrollEnabled}
    >
      {back ? (
        <TouchableOpacity
          style={styles.backButton}
          onPress={goBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Text style={styles.backText}>‹ Back</Text>
        </TouchableOpacity>
      ) : null}

      <Text style={styles.eyebrow}>{eyebrow}</Text>
      <Text style={styles.heading}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}

      {children}
    </ScrollView>
  );
}

export function SectionTitle({
  title,
  right,
}: {
  title: string;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {right ?? null}
    </View>
  );
}

/** A flat glass panel for grouping content (cheaper than a blurred GlassCard). */
export function Panel({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.panel, style]}>{children}</View>;
}

export function Tile({
  value,
  label,
  sub,
  subTone = 'muted',
  compact = false,
}: {
  value: string;
  label: string;
  sub?: string;
  subTone?: Tone;
  /** Smaller value text, for rows of three narrow tiles. */
  compact?: boolean;
}) {
  return (
    <View style={styles.tile}>
      <Text
        style={[styles.tileValue, compact && styles.tileValueCompact]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>
      <Text style={styles.tileLabel}>{label}</Text>
      {sub ? (
        <Text style={[styles.tileSub, { color: TONE[subTone] }]}>{sub}</Text>
      ) : null}
    </View>
  );
}

export function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[styles.chip, active && styles.chipActive]}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Solid accent button for the main action on a card. */
export function ActionButton({
  title,
  onPress,
  disabled = false,
  variant = 'solid',
  style,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'solid' | 'soft' | 'danger';
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.action,
        variant === 'soft' && styles.actionSoft,
        variant === 'danger' && styles.actionDanger,
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <Text
        style={[
          styles.actionText,
          variant === 'soft' && styles.actionTextSoft,
          variant === 'danger' && styles.actionTextDanger,
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}

export function ProgressBar({
  value,
  max,
  color,
}: {
  value: number;
  max: number;
  color?: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;

  return (
    <View style={styles.barTrack}>
      <View
        style={[
          styles.barFill,
          { width: `${pct}%`, backgroundColor: color ?? palette.accent },
        ]}
      />
    </View>
  );
}

export function EmptyNote({ children }: { children: React.ReactNode }) {
  return <Text style={styles.empty}>{children}</Text>;
}

const styles = themedStyles(() => ({
  screen: { flex: 1, backgroundColor: 'transparent' },
  container: {
    padding: 20,
    paddingTop: 55,
    paddingBottom: 140,
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
  },
  backButton: {
    alignSelf: 'flex-start',
    paddingVertical: 9,
    paddingHorizontal: 12,
    backgroundColor: glass.fill,
    ...glass.web,
    borderRadius: 10,
    marginBottom: 22,
  },
  backText: { color: palette.accent, fontSize: 13, fontWeight: '800' },
  eyebrow: {
    color: palette.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 8,
  },
  heading: { color: '#FFFFFF', fontSize: 30, fontWeight: '800' },
  subtitle: {
    color: '#858B99',
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
    marginBottom: 20,
  },

  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 22,
    marginBottom: 12,
    gap: 10,
  },
  sectionTitle: { color: '#FFFFFF', fontSize: 19, fontWeight: '800', flexShrink: 1 },

  panel: {
    backgroundColor: glass.fill,
    ...glass.web,
    borderColor: glass.edge,
    ...glass.lit,
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
  },

  tile: {
    flex: 1,
    minWidth: 96,
    backgroundColor: glass.fillInset,
    borderRadius: 14,
    padding: 12,
  },
  tileValue: { color: '#FFFFFF', fontSize: 21, fontWeight: '800' },
  tileValueCompact: { fontSize: 17 },
  tileLabel: { color: '#858B99', fontSize: 11, marginTop: 4 },
  tileSub: { fontSize: 11, fontWeight: '700', marginTop: 4 },

  chip: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    backgroundColor: glass.fill,
    borderColor: glass.edge,
    borderWidth: 1,
    borderRadius: 999,
  },
  chipActive: { backgroundColor: glass.tint, borderColor: palette.accent },
  chipText: { color: '#C3C7D1', fontSize: 12, fontWeight: '800' },
  chipTextActive: { color: palette.accent },

  action: {
    backgroundColor: palette.accent,
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionSoft: { backgroundColor: glass.tint, borderWidth: 1, borderColor: glass.tintEdge },
  actionDanger: { backgroundColor: glass.danger, borderWidth: 1, borderColor: glass.dangerEdge },
  actionText: { color: '#10130B', fontSize: 14, fontWeight: '900' },
  actionTextSoft: { color: palette.accent },
  actionTextDanger: { color: '#FCA5A5' },
  pressed: { opacity: 0.75, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.45 },

  barTrack: {
    height: 7,
    borderRadius: 8,
    backgroundColor: glass.track,
    overflow: 'hidden',
  },
  barFill: { height: 7, borderRadius: 8 },

  empty: { color: '#858B99', fontSize: 13, lineHeight: 20 },
}));
