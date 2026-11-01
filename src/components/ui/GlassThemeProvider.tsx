import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import { Platform } from 'react-native';

import {
  DEFAULT_THEME_ID,
  GlassThemeDef,
  THEME_STORAGE_KEY,
  THEMES,
  ThemeId,
  applyTheme,
  getTheme,
  isThemeId,
} from '../../constants/themes';

type GlassThemeContextValue = {
  themeId: ThemeId;
  theme: GlassThemeDef;
  setThemeId: (id: ThemeId) => void;
};

const GlassThemeContext = createContext<GlassThemeContextValue>({
  themeId: DEFAULT_THEME_ID,
  theme: THEMES[0],
  setThemeId: () => {},
});

/** On web, localStorage is readable synchronously. */
function readSavedThemeSync(): ThemeId | null {
  if (Platform.OS !== 'web') return null;

  try {
    const saved = globalThis.localStorage?.getItem(THEME_STORAGE_KEY);
    return isThemeId(saved) ? saved : null;
  } catch {
    return null;
  }
}

// useLayoutEffect warns when rendered on a server; fall back to useEffect there.
const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export function GlassThemeProvider({ children }: { children: React.ReactNode }) {
  // Always START from the default theme, so the first render matches whatever
  // was rendered before JavaScript loaded (pre-rendered HTML, or a refresh).
  // Starting from the saved theme instead can leave the first screen on screen
  // keeping the default theme's styles while screens opened later are right.
  const [themeId, setId] = useState<ThemeId>(DEFAULT_THEME_ID);

  const adopt = useCallback((saved: ThemeId) => {
    setId((current) => {
      if (current === saved) return current;
      applyTheme(saved);
      return saved;
    });
  }, []);

  // Web: apply the saved theme before the browser paints, so there is no
  // visible flash of the default.
  useIsomorphicLayoutEffect(() => {
    const saved = readSavedThemeSync();
    if (saved) adopt(saved);
  }, [adopt]);

  // Native (and web as a backstop): load from async storage.
  useEffect(() => {
    let active = true;

    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((saved) => {
        if (active && isThemeId(saved)) adopt(saved);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [adopt]);

  const setThemeId = useCallback((id: ThemeId) => {
    // Update the live palette first so everything that re-renders because of
    // the state change below already sees the new colours.
    applyTheme(id);
    setId(id);

    AsyncStorage.setItem(THEME_STORAGE_KEY, id).catch((error) => {
      console.warn('Could not save theme:', error);
    });
  }, []);

  const value = useMemo(
    () => ({ themeId, theme: getTheme(themeId), setThemeId }),
    [themeId, setThemeId],
  );

  return (
    <GlassThemeContext.Provider value={value}>
      {children}
    </GlassThemeContext.Provider>
  );
}

export function useGlassTheme() {
  return useContext(GlassThemeContext);
}
