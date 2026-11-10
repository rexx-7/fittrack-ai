import AsyncStorage from '@react-native-async-storage/async-storage';

import { dateKey } from './dates';
import { KEYS } from './keys';

export function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Read and parse JSON. Any failure (missing, corrupt) gives the fallback. */
export async function readJSON<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** Returns false (instead of throwing) when the write fails. */
export async function writeJSON(key: string, value: unknown): Promise<boolean> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn(`Could not save ${key}:`, error);
    return false;
  }
}

/** Raw strings for many keys at once. */
export async function readMany(
  keys: string[],
): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  keys.forEach((key) => {
    out[key] = null;
  });

  try {
    const pairs = await AsyncStorage.multiGet(keys);
    pairs.forEach(([key, value]) => {
      out[key] = value;
    });
  } catch (error) {
    console.warn('Could not read storage:', error);
  }

  return out;
}

type WaterHistory = Record<string, { amount: number; goal: number }>;

const WATER_HISTORY_DAYS = 400;

/**
 * Keeps a per-day record of water intake. The existing water log only holds
 * TODAY, so without this there is nothing to build a weekly view from.
 */
export async function recordWaterDay(
  day: string,
  amount: number,
  goal: number,
): Promise<void> {
  try {
    const history = await readJSON<WaterHistory>(KEYS.waterHistory, {});
    const safe: WaterHistory =
      history && typeof history === 'object' && !Array.isArray(history)
        ? history
        : {};

    safe[day] = {
      amount: Math.max(0, Math.round(amount)),
      goal: Math.max(1, Math.round(goal)),
    };

    // Keep the log from growing forever.
    const keys = Object.keys(safe).sort();
    if (keys.length > WATER_HISTORY_DAYS) {
      keys.slice(0, keys.length - WATER_HISTORY_DAYS).forEach((k) => {
        delete safe[k];
      });
    }

    await writeJSON(KEYS.waterHistory, safe);
  } catch (error) {
    console.warn('Could not record water history:', error);
  }
}

export function todayKey(): string {
  return dateKey(new Date());
}
