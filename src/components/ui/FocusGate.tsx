import { useNavigation } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useGlassTheme } from './GlassThemeProvider';

/**
 * Hides a screen while its tab isn't focused, without unmounting it (so any
 * in-progress state is kept).
 *
 * Needed because scenes are transparent: on web, tabs you have already
 * visited stay mounted, and without an opaque background they would all show
 * through each other.
 *
 * It also re-renders the screen in place when the theme changes. The screen
 * element is cloned with the theme id so React doesn't skip it as unchanged.
 */
export function FocusGate({ children }: { children: React.ReactElement }) {
  const navigation = useNavigation();
  const { themeId } = useGlassTheme();
  const [focused, setFocused] = useState(() => navigation.isFocused());

  useEffect(() => {
    setFocused(navigation.isFocused());

    const offFocus = navigation.addListener('focus', () => setFocused(true));
    const offBlur = navigation.addListener('blur', () => setFocused(false));

    return () => {
      offFocus();
      offBlur();
    };
  }, [navigation]);

  return (
    <View
      pointerEvents={focused ? 'auto' : 'none'}
      style={{ flex: 1, display: focused ? 'flex' : 'none' }}
    >
      {React.cloneElement(children as React.ReactElement<any>, {
        __theme: themeId,
      })}
    </View>
  );
}
