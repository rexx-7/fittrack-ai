import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePathname, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Haptic';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useGlassTheme } from './GlassThemeProvider';

const PROFILE_STORAGE_KEY = '@fittrack_ai_profile_v1';

/** Size of the button; screens keep this much room free on the right of their header. */
export const PROFILE_BUTTON_SIZE = 46;

/**
 * Round profile avatar pinned to the top-right of every page (like the one on
 * Home). Hidden on the Profile page itself.
 */
export function ProfileButton() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { theme } = useGlassTheme();
  const [initial, setInitial] = useState('F');

  // Re-read when the page changes, so a name saved in Profile shows up at once.
  useEffect(() => {
    let alive = true;

    AsyncStorage.getItem(PROFILE_STORAGE_KEY)
      .then((raw) => {
        if (!alive) return;
        const name = raw ? JSON.parse(raw)?.name : '';
        setInitial(
          typeof name === 'string' && name.trim()
            ? name.trim().charAt(0).toUpperCase()
            : 'F',
        );
      })
      .catch(() => {});

    return () => {
      alive = false;
    };
  }, [pathname]);

  if (pathname === '/profile') return null;

  // Same vertical spot as the avatar on Home.
  const top = Math.max(insets.top, 18) + 12;

  return (
    <View pointerEvents="box-none" style={[styles.root, { top }]}>
      <Pressable
        onPress={() => router.navigate('/profile')}
        accessibilityRole="button"
        accessibilityLabel="Open profile"
        hitSlop={8}
        style={({ pressed }) => [
          styles.button,
          { borderColor: theme.accent },
          pressed && styles.pressed,
        ]}
      >
        <Text style={[styles.text, { color: theme.accent }]}>{initial}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    right: 20,
    zIndex: 50,
  },
  button: {
    width: PROFILE_BUTTON_SIZE,
    height: PROFILE_BUTTON_SIZE,
    borderRadius: PROFILE_BUTTON_SIZE / 2,
    // Opaque enough to stay readable over scrolling content.
    backgroundColor: 'rgba(22,25,36,0.72)',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.95 }],
  },
  text: {
    fontSize: 20,
    fontWeight: '800',
  },
});
