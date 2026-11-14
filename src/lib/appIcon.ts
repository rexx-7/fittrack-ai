import { Platform } from 'react-native';

import { KEYS } from './keys';
import { readJSON, writeJSON } from './storage';

/**
 * Changes the home-screen app icon to match the chosen theme.
 *
 * Needs the expo-alternate-app-icons package, the icons listed in app.json,
 * and a real build (not Expo Go). Anywhere that isn't available (web, Expo Go,
 * a build made before the package was added) this quietly does nothing.
 *
 * iOS shows its own "You have changed the icon" message each time the icon
 * really changes, so changes are held back for a moment while you try themes.
 */
const DEFAULT_THEME = 'aurora';

let followsTheme = true;
let loaded: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

function loadSetting(): Promise<void> {
  if (!loaded) {
    loaded = readJSON<boolean>(KEYS.appIconFollowsTheme, true)
      .then((v) => {
        followsTheme = v !== false;
      })
      .catch(() => undefined);
  }
  return loaded;
}

type IconModule = {
  supportsAlternateIcons: boolean;
  setAlternateAppIcon: (name: string | null) => Promise<string | null>;
  getAppIconName: () => string | null;
};

function getModule(): IconModule | null {
  if (Platform.OS === 'web') return null;
  try {
    // Loaded only when needed so a missing package can never break startup.
    const mod = require('expo-alternate-app-icons') as IconModule;
    return mod && mod.supportsAlternateIcons ? mod : null;
  } catch {
    return null;
  }
}

/** The icon name for a theme: Aurora keeps the original icon, others are Ocean, Sunset, … */
export function iconNameForTheme(themeId: string): string | null {
  if (themeId === DEFAULT_THEME) return null;
  return themeId.charAt(0).toUpperCase() + themeId.slice(1);
}

async function apply(themeId: string) {
  const mod = getModule();
  if (!mod) return;
  const wanted = iconNameForTheme(themeId);
  if ((mod.getAppIconName() ?? null) === wanted) return;
  try {
    await mod.setAlternateAppIcon(wanted);
  } catch {
    // The device refused (for example the icon isn't in this build). Ignore.
  }
}

export function scheduleAppIcon(themeId: string) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(async () => {
    await loadSetting();
    if (followsTheme) await apply(themeId);
  }, 1800);
}

export async function appIconFollowsTheme(): Promise<boolean> {
  await loadSetting();
  return followsTheme;
}

export function appIconSupported(): boolean {
  return getModule() !== null;
}

export async function setAppIconFollowsTheme(value: boolean, themeId: string) {
  followsTheme = value;
  loaded = Promise.resolve();
  try {
    await writeJSON(KEYS.appIconFollowsTheme, value);
  } catch {
    // Still applies for this session.
  }
  if (timer) clearTimeout(timer);
  // On: match the current theme now. Off: go back to the original icon.
  await apply(value ? themeId : DEFAULT_THEME);
}
