import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  LayoutChangeEvent,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { withAlpha } from '../../constants/themes';
import { haptic } from '../../lib/haptics';
import { GlassBar, GlassLayers } from './Glass';
import { useGlassTheme } from './GlassThemeProvider';

/**
 * iOS 26-style Liquid Glass tab bar.
 *
 *  - One glass "lens" sits behind the active tab.
 *  - Touch the bar and it swells; the lens grows, brightens and FOLLOWS your
 *    finger across the tabs (drag or tap).
 *  - Let go and the lens springs to the nearest tab, the bar settles back,
 *    and that tab opens.
 */

/** Set to false for an icon-only bar like Instagram's. */
const SHOW_LABELS = true;

// Springs run on the UI thread (Reanimated), so they stay smooth at the
// display's full refresh rate — 120Hz on ProMotion — even if JS is busy.
const FIRM = { stiffness: 420, damping: 30, mass: 1 }; // chasing a finger
const SOFT = { stiffness: 260, damping: 20, mass: 1 }; // settling, a little overshoot
const PRESS_IN = { stiffness: 300, damping: 18, mass: 1 };
const PRESS_OUT = { stiffness: 300, damping: 16, mass: 1 };

const BAR_SWELL = 0.055; // bar grows 5.5% while touched
const LENS_SWELL = 0.14; // lens grows 14%
const LENS_GLOW = 0.14; // lens brightens

const BAR_HEIGHT = 68;
const BAR_MARGIN = 16;
const PAD = 6;
const LENS_HEIGHT = 56;
const LENS_INSET = 2;
const ACTIVE = '#FFFFFF';
const INACTIVE = 'rgba(255,255,255,0.6)';

type IconName = 'home' | 'workout' | 'cardio' | 'nutrition' | 'progress' | 'profile' | 'search' | 'post' | 'ranking' | 'messages';

type TabItem = { name: string; icon: IconName; fallback: string };

const TABS: TabItem[] = [
  { name: 'index', icon: 'home', fallback: 'Home' },
  { name: 'workout', icon: 'workout', fallback: 'Workout' },
  { name: 'cardio', icon: 'cardio', fallback: 'Cardio' },
  { name: 'nutrition', icon: 'nutrition', fallback: 'Nutrition' },
  { name: 'progress', icon: 'progress', fallback: 'Progress' },
  // Profile lives in the top-right avatar button (see ProfileButton), not here.
];

/* -------------------------------------------------------------------------- */
/*  Geometry (pure, so it can be tested)                                      */
/* -------------------------------------------------------------------------- */

export function tabMath(barWidth: number, count: number) {
  const slot = Math.max(0, (barWidth - PAD * 2) / Math.max(count, 1));
  const lensWidth = Math.max(0, slot - LENS_INSET * 2);
  const minX = PAD + LENS_INSET;
  const maxX = minX + slot * (count - 1);

  const clamp = (v: number, lo: number, hi: number) =>
    Math.min(hi, Math.max(lo, v));

  return {
    slot,
    lensWidth,
    minX,
    maxX,
    /** Left edge of the lens when resting on tab i. */
    slotX: (i: number) => minX + slot * i,
    /** Where the lens should be when a finger is at `localX` in the bar. */
    targetFromLocal: (localX: number) =>
      clamp(localX - lensWidth / 2, minX, maxX),
    /** Tab index nearest to a lens position. */
    nearest: (lensX: number) =>
      clamp(Math.round((lensX - minX) / (slot || 1)), 0, count - 1),
  };
}

/* -------------------------------------------------------------------------- */
/*  Icons — outline when idle, filled when under the lens                     */
/* -------------------------------------------------------------------------- */

const TabIcon = memo(function TabIcon({
  name,
  color,
  filled,
}: {
  name: IconName;
  color: string;
  filled: boolean;
}) {
  const shape = {
    stroke: color,
    strokeWidth: 1.9,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: filled ? color : 'none',
  };
  const line = { ...shape, fill: 'none' };

  return (
    <Svg width={25} height={25} viewBox="0 0 24 24">
      {name === 'home' && (
        <Path
          d="M3.5 10.6 12 3.5l8.5 7.1V19.5a1.5 1.5 0 0 1-1.5 1.5h-4.2v-5.6H9.2V21H5a1.5 1.5 0 0 1-1.5-1.5z"
          {...shape}
        />
      )}

      {name === 'workout' && (
        <>
          <Rect x="2.5" y="9" width="3" height="6" rx="1" {...shape} />
          <Rect x="5.5" y="6.5" width="3" height="11" rx="1" {...shape} />
          <Rect x="15.5" y="6.5" width="3" height="11" rx="1" {...shape} />
          <Rect x="18.5" y="9" width="3" height="6" rx="1" {...shape} />
          <Line x1="8.5" y1="12" x2="15.5" y2="12" {...line} />
        </>
      )}

      {name === 'cardio' && (
        <>
          <Path d="M3 12h4l2.2-5.5L13 18l2.2-6H21" {...line} />
          <Path d="M3 12h4l2.2-5.5L13 18l2.2-6H21" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </>
      )}

      {name === 'nutrition' && (
        <>
          <Path
            d="M12 7.2C10.2 5.4 6.2 5.6 5 9c-1.3 3.6.4 8.4 2.7 10.8 1.1 1.2 2.6 1.2 4.3.4 1.7.8 3.2.8 4.3-.4 2.3-2.4 4-7.2 2.7-10.8-1.2-3.4-5.2-3.6-7-1.8z"
            {...shape}
          />
          <Path d="M12 7.2c0-2 .9-3.4 2.6-4.2" {...line} />
        </>
      )}

      {name === 'progress' && (
        <>
          <Rect x="4" y="12" width="4" height="8" rx="1.2" {...shape} />
          <Rect x="10" y="5" width="4" height="15" rx="1.2" {...shape} />
          <Rect x="16" y="9" width="4" height="11" rx="1.2" {...shape} />
        </>
      )}

      {name === 'search' && (
        <>
          <Circle cx="10.5" cy="10.5" r="6.5" {...line} strokeWidth={filled ? 2.8 : 1.9} />
          <Path d="M15.5 15.5 20.5 20.5" {...line} strokeWidth={filled ? 2.8 : 1.9} />
        </>
      )}

      {name === 'post' && (
        <>
          <Rect x="3.5" y="3.5" width="17" height="17" rx="5" {...shape} />
          <Path d="M12 8v8M8 12h8" {...line} stroke={filled ? '#1B1E2A' : color} />
        </>
      )}

      {name === 'ranking' && (
        <>
          <Path d="M7 4h10v5a5 5 0 0 1-10 0z" {...shape} />
          <Path d="M7 6H4c0 3 1.5 4 3.5 4M17 6h3c0 3-1.5 4-3.5 4M12 14v4M8 20h8" {...line} />
        </>
      )}

      {name === 'messages' && (
        <Path d="M4 5h16v11H11l-5 4v-4H4z" {...shape} />
      )}

      {name === 'profile' && (
        <>
          <Circle cx="12" cy="8" r="4" {...shape} />
          <Path d="M4.5 20.5c0-3.9 3.4-6.5 7.5-6.5s7.5 2.6 7.5 6.5z" {...shape} />
        </>
      )}
    </Svg>
  );
});

/* -------------------------------------------------------------------------- */
/*  The bar                                                                   */
/* -------------------------------------------------------------------------- */

// Props come from React Navigation's bottom-tabs; typed loosely because that
// package isn't a direct dependency of this project.
export function GlassTabBar({ state, descriptors, navigation, tabs = TABS }: any) {
  const insets = useSafeAreaInsets();
  const { theme } = useGlassTheme(); // also re-renders the bar on theme change

  const [barWidth, setBarWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [keyboardUp, setKeyboardUp] = useState(false);

  const barRef = useRef<any>(null);
  const x = useSharedValue(0); // lens left edge
  const press = useSharedValue(0); // 0 rest → 1 touched

  const dragging = useRef(false);
  const placed = useRef(false);
  const targetX = useRef(0);
  const hoverRef = useRef<number | null>(null);
  const barLeft = useRef(BAR_MARGIN);
  const lastFocused = useRef(0);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Only the real tabs; hidden routes (history, etc.) never appear.
  const visible = useMemo(
    () =>
      (tabs as TabItem[]).map((t) => {
        const route = state.routes.find((r: any) => r.name === t.name);
        return route ? { ...t, route } : null;
      }).filter(Boolean) as (TabItem & { route: any })[],
    [state.routes, tabs],
  );

  const count = visible.length;
  const math = tabMath(barWidth, count);

  // If a hidden route is focused, keep the lens on the last real tab.
  const focusedName = state.routes[state.index]?.name;
  const found = visible.findIndex((v) => v.name === focusedName);
  if (found >= 0) lastFocused.current = found;
  const focusedIdx = Math.min(lastFocused.current, Math.max(count - 1, 0));
  // Profile is opened from the avatar button, so no tab should look selected.
  const onProfile = focusedName === 'profile';

  // Latest values for the (stable) PanResponder handlers.
  const latest = useRef<any>({});
  latest.current = { math, visible, navigation, focusedIdx, count, onProfile };

  const setHoverBoth = (v: number | null) => {
    hoverRef.current = v;
    setHover(v);
  };

  const springLens = (to: number, soft = false) => {
    x.value = withSpring(to, soft ? SOFT : FIRM);
  };

  const springPress = (to: number) => {
    press.value = withSpring(to, to === 1 ? PRESS_IN : PRESS_OUT);
  };

  // Keep the lens on the focused tab (initial placement, resize, or when
  // navigation happens some other way).
  useEffect(() => {
    if (!barWidth || dragging.current) return;

    const to = tabMath(barWidth, count).slotX(focusedIdx);

    if (!placed.current) {
      x.value = to;
      placed.current = true;
    } else {
      springLens(to, true);
    }

    if (settleTimer.current) clearTimeout(settleTimer.current);
    setHoverBoth(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [barWidth, focusedIdx, count]);

  // Hide while the keyboard is up (native only).
  useEffect(() => {
    if (Platform.OS === 'web') return;

    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const a = Keyboard.addListener(showEvt, () => setKeyboardUp(true));
    const b = Keyboard.addListener(hideEvt, () => setKeyboardUp(false));

    return () => {
      a.remove();
      b.remove();
    };
  }, []);

  useEffect(
    () => () => {
      if (settleTimer.current) clearTimeout(settleTimer.current);
    },
    [],
  );

  const commit = (i: number) => {
    const { visible: tabs, navigation: nav } = latest.current;
    const route = tabs[i]?.route;
    if (!route) return;

    const event = nav.emit({
      type: 'tabPress',
      target: route.key,
      canPreventDefault: true,
    });

    if (!event.defaultPrevented) {
      haptic.selection();
      nav.navigate(route.name, route.params);
    }
  };

  const follow = (pageX: number) => {
    const m = latest.current.math;
    targetX.current = m.targetFromLocal(pageX - barLeft.current);
    springLens(targetX.current);

    // Highlight whichever tab the lens is over.
    const i = m.nearest(targetX.current);
    if (i !== hoverRef.current) setHoverBoth(i);
  };

  const finish = () => {
    const { math: m, focusedIdx: current, onProfile: onHiddenPage } = latest.current;
    const i = m.nearest(targetX.current);

    dragging.current = false;
    springLens(m.slotX(i), true);
    springPress(0);

    // On Profile no tab is active, so tapping any tab (even the last one used) must navigate.
    if (i === current && !onHiddenPage) {
      setHoverBoth(null);
      return;
    }

    setHoverBoth(i);
    commit(i);

    // If something vetoed the navigation, glide back to where we were.
    settleTimer.current = setTimeout(() => {
      if (dragging.current || hoverRef.current === null) return;
      setHoverBoth(null);
      springLens(latest.current.math.slotX(latest.current.focusedIdx), true);
    }, 700);
  };

  const cancel = () => {
    dragging.current = false;
    springPress(0);
    setHoverBoth(null);
    springLens(latest.current.math.slotX(latest.current.focusedIdx), true);
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,

      onPanResponderGrant: (_e, g) => {
        if (settleTimer.current) clearTimeout(settleTimer.current);
        dragging.current = true;
        springPress(1);
        follow(g.x0);
      },
      onPanResponderMove: (_e, g) => follow(g.moveX),
      onPanResponderRelease: () => finish(),
      onPanResponderTerminate: () => cancel(),
    }),
  ).current;

  const onLayout = (e: LayoutChangeEvent) => {
    setBarWidth(e.nativeEvent.layout.width);

    // Need the bar's position on screen to map finger → lens.
    requestAnimationFrame(() => {
      barRef.current?.measureInWindow?.((px: number) => {
        if (typeof px === 'number' && !Number.isNaN(px)) barLeft.current = px;
      });
    });
  };

  const barStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + BAR_SWELL * press.value }],
  }));
  const lensStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { scale: 1 + LENS_SWELL * press.value }],
  }));
  const glowStyle = useAnimatedStyle(() => ({
    opacity: LENS_GLOW * press.value,
  }));

  if (keyboardUp) return null;

  const bottom = Platform.OS === 'web' ? 14 : Math.max(insets.bottom - 8, 14);
  const shown = hover ?? (onProfile ? -1 : focusedIdx);

  // Stop the browser from treating a horizontal drag as a page gesture.
  const webTouch: ViewStyle | null =
    Platform.OS === 'web'
      ? ({ touchAction: 'none', userSelect: 'none' } as unknown as ViewStyle)
      : null;

  return (
    <View pointerEvents="box-none" style={[styles.root, { bottom }]}>
      <View
        ref={barRef}
        onLayout={onLayout}
        style={[styles.bar, webTouch]}
        {...pan.panHandlers}
      >
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, barStyle]}
        >
          {/* Solid-enough base so the bar is visible even if the native blur
              doesn't paint inside the animated (scaled) view. */}
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: BAR_HEIGHT / 2,
                backgroundColor: 'rgba(22,25,36,0.62)',
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.18)',
              },
            ]}
          />
          <GlassBar radius={34} />

          {barWidth > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.lens,
                { width: math.lensWidth, opacity: onProfile ? 0 : 1 },
                lensStyle,
              ]}
            >
              <GlassLayers
                radius={LENS_HEIGHT / 2}
                intensity={0}
                blur={false}
                wash="rgba(255,255,255,0.22)"
              />
              <View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, { backgroundColor: withAlpha(theme.accent, 0.20) }]}
              />
              <Animated.View
                pointerEvents="none"
                style={[StyleSheet.absoluteFill, { backgroundColor: '#FFFFFF' }, glowStyle]}
              />
            </Animated.View>
          ) : null}

          <View pointerEvents="none" style={styles.row}>
            {visible.map((tab, i) => {
              const active = i === shown;
              const color = active ? ACTIVE : INACTIVE;
              const label =
                descriptors[tab.route.key]?.options?.title ?? tab.fallback;

              return (
                <View
                  key={tab.name}
                  accessible
                  accessibilityRole="tab"
                  accessibilityLabel={label}
                  accessibilityState={{ selected: i === focusedIdx }}
                  onAccessibilityTap={() => commit(i)}
                  style={[styles.slot, { width: math.slot }]}
                >
                  <TabIcon name={tab.icon} color={color} filled={active} />
                  {SHOW_LABELS ? (
                    <Text style={[styles.label, { color }]} numberOfLines={1}>
                      {label}
                    </Text>
                  ) : null}
                </View>
              );
            })}
            </View>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    left: BAR_MARGIN,
    right: BAR_MARGIN,
  },
  bar: {
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
    // Soft contact shadow under the capsule.
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
  },
  lens: {
    position: 'absolute',
    left: 0,
    top: (BAR_HEIGHT - LENS_HEIGHT) / 2,
    height: LENS_HEIGHT,
    borderRadius: LENS_HEIGHT / 2,
    overflow: 'hidden',
  },
  row: {
    position: 'absolute',
    left: PAD,
    right: PAD,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
  },
  slot: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  label: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
