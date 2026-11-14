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
import { Platform, View } from 'react-native';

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
import { scheduleAppIcon } from '../../lib/appIcon';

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

/** On web, localStorage can be read synchronously. */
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

// How long to wait for async storage before giving up and using the default.
const STORAGE_TIMEOUT_MS = 1500;

/**
 * Holds the current theme.
 *
 * Nothing theme-dependent is rendered until the saved theme is known. That is
 * deliberate: a production web deploy ships HTML that was pre-rendered with
 * the DEFAULT theme, and the browser then "hydrates" it. React does not repaint
 * mismatched styles during hydration, so whatever hydrated first (Home) could
 * stay stuck in the default theme while later screens were right. Rendering the
 * app fresh on the client, after the theme is applied, avoids hydrating it at
 * all. The server and the first client render both just show a plain dark
 * screen, so they always match.
 */
export function GlassThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeId, setId] = useState<ThemeId>(DEFAULT_THEME_ID);
  const [ready, setReady] = useState(false);

  useIsomorphicLayoutEffect(() => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    // Apply the palette BEFORE the app first renders, so every style sheet is
    // built under the right theme from the start.
    const finish = (id: ThemeId) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);

      applyTheme(id);
      setId(id);
      setReady(true);
    };

    const saved = readSavedThemeSync();

    if (saved) {
      finish(saved); // web: synchronous, so there is no visible flash
    } else {
      timer = setTimeout(() => finish(DEFAULT_THEME_ID), STORAGE_TIMEOUT_MS);

      AsyncStorage.getItem(THEME_STORAGE_KEY)
        .then((value) => finish(isThemeId(value) ? value : DEFAULT_THEME_ID))
        .catch(() => finish(DEFAULT_THEME_ID));
    }

    return () => {
      done = true;
      if (timer) clearTimeout(timer);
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

  // Keep the home-screen icon in step with the theme (held back briefly).
  useEffect(() => {
    if (ready) scheduleAppIcon(themeId);
  }, [ready, themeId]);

  const value = useMemo(
    () => ({ themeId, theme: getTheme(themeId), setThemeId }),
    [themeId, setThemeId],
  );

  return (
    <GlassThemeContext.Provider value={value}>
      {ready ? children : <View style={{ flex: 1, backgroundColor: '#05060A' }} />}
    </GlassThemeContext.Provider>
  );
}

export function useGlassTheme() {
  return useContext(GlassThemeContext);
}
