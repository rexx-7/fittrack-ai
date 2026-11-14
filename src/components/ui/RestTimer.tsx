import React, { useEffect, useRef, useState } from 'react';
import { Platform, Text, Vibration, View } from 'react-native';
import { haptic } from '../../lib/haptics';
import { Pressable } from './Haptic';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { glass } from '../../constants/glassTheme';
import { palette, themedStyles } from '../../constants/themes';
import { formatClock } from '../../lib/dates';

type Props = {
  /** When the rest ends (epoch ms). Null hides the timer. */
  endsAt: number | null;
  /** Length of the current rest, for the progress bar. */
  totalSec: number;
  /** Add or remove seconds, e.g. +15 / -15. */
  onAdjust: (deltaSec: number) => void;
  onDismiss: () => void;
};

/**
 * A floating countdown that sits just above the tab bar. It buzzes once when
 * the rest is over and tidies itself away a few seconds later.
 */
export function RestTimer({ endsAt, totalSec, onAdjust, onDismiss }: Props) {
  const insets = useSafeAreaInsets();
  const [now, setNow] = useState(() => Date.now());

  // Keep the latest callback without restarting the timers below.
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  const buzzedFor = useRef<number | null>(null);

  useEffect(() => {
    if (endsAt === null) return undefined;

    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [endsAt]);

  const remainingMs = endsAt === null ? 0 : endsAt - now;
  const finished = endsAt !== null && remainingMs <= 0;

  useEffect(() => {
    if (endsAt === null || !finished) return undefined;

    if (buzzedFor.current !== endsAt) {
      buzzedFor.current = endsAt;
      try {
        haptic.success();
        Vibration.vibrate(Platform.OS === 'android' ? [0, 250, 120, 250] : 400);
      } catch {
        // Vibration isn't available everywhere (e.g. some browsers).
      }
    }

    const timeout = setTimeout(() => dismissRef.current(), 4000);
    return () => clearTimeout(timeout);
  }, [endsAt, finished]);

  if (endsAt === null) return null;

  const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const pct = totalSec > 0 ? Math.max(0, Math.min(1, remainingMs / 1000 / totalSec)) : 0;

  // Sit above the floating tab bar (68px tall, lifted off the bottom edge).
  const bottom = Math.max(insets.bottom - 8, 14) + 68 + 12;

  return (
    <View style={[styles.wrap, { bottom }]} pointerEvents="box-none">
      <View style={[styles.pill, finished && styles.pillDone]}>
        <View style={styles.timeBlock}>
          <Text style={styles.label}>{finished ? 'REST OVER' : 'REST'}</Text>
          <Text style={styles.time} accessibilityLiveRegion="polite">
            {finished ? 'Go! 💪' : formatClock(remainingSec)}
          </Text>
        </View>

        <View style={styles.track}>
          <View style={[styles.fill, { width: `${(finished ? 1 : pct) * 100}%` }]} />
        </View>

        <View style={styles.buttons}>
          <Pressable
            onPress={() => onAdjust(-15)}
            style={styles.small}
            accessibilityRole="button"
            accessibilityLabel="Subtract 15 seconds"
          >
            <Text style={styles.smallText}>-15</Text>
          </Pressable>
          <Pressable
            onPress={() => onAdjust(15)}
            style={styles.small}
            accessibilityRole="button"
            accessibilityLabel="Add 15 seconds"
          >
            <Text style={styles.smallText}>+15</Text>
          </Pressable>
          <Pressable
            onPress={() => dismissRef.current()}
            style={[styles.small, styles.skip]}
            accessibilityRole="button"
            accessibilityLabel="Skip rest"
          >
            <Text style={[styles.smallText, styles.skipText]}>
              {finished ? 'Done' : 'Skip'}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = themedStyles(() => ({
  wrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    alignItems: 'center',
    zIndex: 50,
  },
  pill: {
    width: '100%',
    maxWidth: 520,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: 'rgba(16,19,28,0.94)',
    borderWidth: 1,
    borderColor: palette.alpha(0.55),
    ...glass.web,
  },
  pillDone: { borderColor: palette.accent, backgroundColor: 'rgba(22,30,14,0.96)' },
  timeBlock: { minWidth: 66 },
  label: { color: palette.accent, fontSize: 9, fontWeight: '800', letterSpacing: 1.5 },
  time: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', marginTop: 1 },
  track: {
    flex: 1,
    height: 6,
    borderRadius: 6,
    backgroundColor: glass.track,
    overflow: 'hidden',
  },
  fill: { height: 6, borderRadius: 6, backgroundColor: palette.accent },
  buttons: { flexDirection: 'row', gap: 6 },
  small: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 11,
    backgroundColor: glass.fillRaised,
    borderWidth: 1,
    borderColor: glass.edge,
  },
  smallText: { color: '#E5E7EB', fontSize: 12, fontWeight: '800' },
  skip: { backgroundColor: palette.accent, borderColor: palette.accent },
  skipText: { color: '#10130B' },
}));
