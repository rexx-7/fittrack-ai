import { Linking } from 'react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';

import { loadConnected, saveConnected } from './storage';
import type { StepsProvider } from './types';

/**
 * Apple Health (HealthKit).
 *
 * HealthKit merges everything that writes steps — the iPhone, a paired Apple
 * Watch, and other watches/apps that sync into Apple Health — and a
 * "cumulative sum" statistics query de-duplicates overlapping sources. So we
 * never add samples up ourselves.
 *
 * Library: @kingstinct/react-native-healthkit (v9 API; a v8-style fallback is
 * included). This is the ONLY file that touches it.
 */

const STEP_COUNT = 'HKQuantityTypeIdentifierStepCount';

/** Loaded lazily so the app still runs (in manual mode) when the native
 *  module isn't in the build — Expo Go, or before the dev build is remade. */
function loadHealthKit(): any | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@kingstinct/react-native-healthkit');
    return mod?.default?.queryStatisticsForQuantity ? mod.default : mod;
  } catch {
    return null;
  }
}

/**
 * Fallback: the iPhone's own motion coprocessor (CoreMotion) through
 * expo-sensors. It needs no HealthKit entitlement, so it also works in builds
 * where HealthKit can't be enabled (for example IPAs signed with a free Apple
 * ID). It counts steps the PHONE recorded, not an Apple Watch's.
 */
function loadPedometer(): any | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-sensors')?.Pedometer ?? null;
  } catch {
    return null;
  }
}

const BACKEND_KEY = '@fittrack_ai_steps_backend_v1';
let backend: 'healthkit' | 'pedometer' = 'healthkit';
let lastError: string | undefined;

async function loadBackend() {
  try {
    const saved = await AsyncStorage.getItem(BACKEND_KEY);
    if (saved === 'pedometer' || saved === 'healthkit') backend = saved;
  } catch {
    /* keep default */
  }
}

function describe(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error ?? '');
  if (/entitlement/i.test(text)) return 'this build was signed without the Apple Health (HealthKit) capability.';
  return text.replace(/\s+/g, ' ').trim().slice(0, 220) || 'unknown error';
}

async function sumSteps(HK: any, start: Date, end: Date): Promise<number> {
  const read = (stats: any): number =>
    Number(stats?.sumQuantity?.quantity ?? 0) || 0;

  try {
    // v9: (identifier, statistics, { filter, unit })
    return read(
      await HK.queryStatisticsForQuantity(STEP_COUNT, ['cumulativeSum'], {
        filter: { startDate: start, endDate: end },
        unit: 'count',
      }),
    );
  } catch (error) {
    // v7/v8: (identifier, statistics, from, to)
    try {
      return read(
        await HK.queryStatisticsForQuantity(
          HK.HKQuantityTypeIdentifier?.stepCount ?? STEP_COUNT,
          [HK.HKStatisticsOptions?.cumulativeSum ?? 'cumulativeSum'],
          start,
          end,
        ),
      );
    } catch {
      throw error;
    }
  }
}

export const healthProvider: StepsProvider = {
  source: 'healthkit',

  get label() {
    return backend === 'pedometer' ? 'iPhone motion' : 'Apple Health';
  },

  get lastError() {
    return lastError;
  },

  async availability() {
    await loadBackend();

    const HK = loadHealthKit();
    const Pedometer = loadPedometer();

    if (backend === 'pedometer' && Pedometer) return { available: true };

    if (!HK) {
      if (Pedometer) {
        backend = 'pedometer';
        return { available: true };
      }

      return {
        available: false,
        reason:
          'Apple Health needs a development build of the app (it does not work in Expo Go).',
      };
    }

    try {
      const ok =
        typeof HK.isHealthDataAvailable === 'function'
          ? await HK.isHealthDataAvailable()
          : true;

      return ok
        ? { available: true }
        : { available: false, reason: 'Apple Health is not available on this device.' };
    } catch {
      return { available: false, reason: 'Apple Health is not available on this device.' };
    }
  },

  // Apple deliberately hides whether READ access was granted, so we can only
  // know that the user has been through the connect flow.
  async hasPermission() {
    return loadConnected();
  },

  async requestPermission() {
    lastError = undefined;

    const HK = loadHealthKit();

    if (HK) {
      try {
        try {
          await HK.requestAuthorization({ toRead: [STEP_COUNT] }); // v9
        } catch (first) {
          try {
            await HK.requestAuthorization([
              HK.HKQuantityTypeIdentifier?.stepCount ?? STEP_COUNT,
            ]); // v8
          } catch {
            throw first;
          }
        }

        backend = 'healthkit';
        await AsyncStorage.setItem(BACKEND_KEY, 'healthkit').catch(() => {});
        await saveConnected(true);
        return true;
      } catch (error) {
        lastError = `Apple Health could not be opened: ${describe(error)}`;
      }
    } else {
      lastError = 'The Apple Health module is not in this build.';
    }

    // HealthKit failed (usually: no HealthKit entitlement in this build).
    // Fall back to the phone's own step counter.
    const Pedometer = loadPedometer();

    if (Pedometer) {
      try {
        const available = await Pedometer.isAvailableAsync?.();
        const permission = await Pedometer.requestPermissionsAsync?.();

        if (available !== false && permission?.granted !== false) {
          backend = 'pedometer';
          await AsyncStorage.setItem(BACKEND_KEY, 'pedometer').catch(() => {});
          await saveConnected(true);
          lastError = undefined;
          return true;
        }

        lastError = `${lastError} Motion & Fitness access was also not allowed.`;
      } catch (error) {
        lastError = `${lastError} Phone step counter: ${describe(error)}`;
      }
    } else {
      lastError = `${lastError} Install expo-sensors to use the phone's step counter instead.`;
    }

    return false;
  },

  async getSteps(start, end) {
    if (backend === 'pedometer') {
      const Pedometer = loadPedometer();
      if (!Pedometer) return 0;

      try {
        // CoreMotion only keeps about the last 7 days.
        const result = await Pedometer.getStepCountAsync(start, end);
        return Number(result?.steps) || 0;
      } catch {
        return 0;
      }
    }

    const HK = loadHealthKit();
    if (!HK) return 0;

    return sumSteps(HK, start, end);
  },

  async openSettings() {
    await Linking.openSettings();
  },
};
