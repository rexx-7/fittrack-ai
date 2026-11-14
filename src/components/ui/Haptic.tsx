import React from 'react';
import {
  GestureResponderEvent,
  Pressable as RNPressable,
  PressableProps,
  TouchableOpacity as RNTouchableOpacity,
  TouchableOpacityProps,
  View,
} from 'react-native';

import { HapticKind, haptic } from '../../lib/haptics';

/**
 * Drop-in replacements for React Native's Pressable and TouchableOpacity that
 * give a small vibration when pressed. Everything else works the same. Pass
 * haptic="none" to stay silent, or "medium" / "success" etc. for a stronger one.
 */
export const Pressable = React.forwardRef<View, PressableProps & { haptic?: HapticKind }>(
  function HapticPressable({ haptic: kind = 'light', onPress, ...rest }, ref) {
    const handle = onPress
      ? (e: GestureResponderEvent) => {
          if (kind !== 'none') haptic[kind]();
          onPress(e);
        }
      : undefined;
    return <RNPressable ref={ref} {...rest} onPress={handle} />;
  },
);

export const TouchableOpacity = React.forwardRef<
  React.ElementRef<typeof RNTouchableOpacity>,
  TouchableOpacityProps & { haptic?: HapticKind }
>(function HapticTouchable({ haptic: kind = 'light', onPress, ...rest }, ref) {
  const handle = onPress
    ? (e: GestureResponderEvent) => {
        if (kind !== 'none') haptic[kind]();
        onPress(e);
      }
    : undefined;
  return <RNTouchableOpacity ref={ref} {...rest} onPress={handle} />;
});
