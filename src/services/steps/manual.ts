import AsyncStorage from '@react-native-async-storage/async-storage';

import { addDays, dateKey, startOfDay } from './dates';
import type { StepsProvider } from './types';

/**
 * Manual step log. Used on web (no health access exists in a browser), in
 * Expo Go, and whenever Apple Health / Health Connect isn't available.
 */

const KEY = '@fittrack_ai_steps_manual_v1';
const MAX_PER_DAY = 200000;

type Store = Record<string, number>;

async function load(): Promise<Store> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Store) : {};
  } catch {
    return {};
  }
}

export async function addManualSteps(key: string, delta: number): Promise<number> {
  const store = await load();
  const next = Math.min(
    MAX_PER_DAY,
    Math.max(0, Math.round((store[key] ?? 0) + delta)),
  );

  store[key] = next;

  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* non-fatal */
  }

  return next;
}

export const manualProvider: StepsProvider = {
  source: 'manual',
  label: 'Manual entry',

  async availability() {
    return { available: true };
  },

  async hasPermission() {
    return true;
  },

  async requestPermission() {
    return true;
  },

  /** Sums the days whose midnight falls inside [start, end). */
  async getSteps(start, end) {
    const store = await load();
    let total = 0;

    for (let d = startOfDay(start); d < end; d = addDays(d, 1)) {
      if (d >= start || dateKey(d) === dateKey(start)) {
        total += store[dateKey(d)] ?? 0;
      }
    }

    return total;
  },
};
