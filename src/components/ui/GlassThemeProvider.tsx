import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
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

/** On web, localStorage is readable synchronously, which avoids a flash of
 *  the default theme on load. */
function readSavedThemeSync(): ThemeId | null {
  if (Platform.OS !== 'web') return null;

  try {
    const saved = globalThis.localStorage?.getItem(THEME_STORAGE_KEY);
    return isThemeId(saved) ? saved : null;
  } catch {
    return null;
  }
}

export function GlassThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeId, setId] = useState<ThemeId>(() => {
    const initial = readSavedThemeSync() ?? DEFAULT_THEME_ID;
    applyTheme(initial);
    return initial;
  });

  // Native: load the saved choice once storage responds.
  useEffect(() => {
    let active = true;

    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((saved) => {
        if (!active || !isThemeId(saved)) return;

        setId((current) => {
          if (current === saved) return current;
          applyTheme(saved);
          return saved;
        });
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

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
