import { Platform } from 'react-native';

/**
 * Keeps the screen on while you train. Uses expo-keep-awake when it is
 * installed; if it isn't (or on web) this quietly does nothing.
 */
type KeepAwake = {
  activateKeepAwakeAsync: (tag?: string) => Promise<void>;
  deactivateKeepAwake: (tag?: string) => Promise<void>;
};

function mod(): KeepAwake | null {
  if (Platform.OS === 'web') return null;
  try {
    return require('expo-keep-awake') as KeepAwake;
  } catch {
    return null;
  }
}

export function keepAwake(tag: string) {
  try {
    void mod()?.activateKeepAwakeAsync(tag).catch(() => undefined);
  } catch {
    // Not available: ignore.
  }
}

export function allowSleep(tag: string) {
  try {
    void mod()?.deactivateKeepAwake(tag).catch(() => undefined);
  } catch {
    // Not available: ignore.
  }
}
