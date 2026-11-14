import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { KEYS } from './keys';
import { readJSON, writeJSON } from './storage';

/**
 * Small vibrations for taps and big moments. One switch (Profile) turns them
 * all off. Safe everywhere: does nothing on web or when a phone has no motor.
 */
let enabled = true;
let loaded = false;

async function load() {
  if (loaded) return;
  loaded = true;
  try {
    enabled = (await readJSON<boolean>(KEYS.hapticsEnabled, true)) !== false;
  } catch {
    enabled = true;
  }
}
void load();

export function hapticsEnabled(): boolean {
  return enabled;
}

export async function setHapticsEnabled(value: boolean): Promise<void> {
  enabled = value;
  loaded = true;
  try {
    await writeJSON(KEYS.hapticsEnabled, value);
  } catch {
    // The switch still works for this session.
  }
  if (value) haptic.light();
}

function run(fn: () => Promise<unknown>) {
  if (!enabled || Platform.OS === 'web') return;
  try {
    void fn().catch(() => undefined);
  } catch {
    // No haptic engine: ignore.
  }
}

export const haptic = {
  /** Ordinary taps. */
  light: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** Bigger actions: start, tick a set. */
  medium: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  heavy: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)),
  /** Moving between tabs, pickers and segments. */
  selection: () => run(() => Haptics.selectionAsync()),
  /** Something finished well: workout saved, territory taken. */
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  error: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};

export type HapticKind = keyof typeof haptic | 'none';
