import { Linking } from 'react-native';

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
  label: 'Apple Health',

  async availability() {
    const HK = loadHealthKit();

    if (!HK) {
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
    const HK = loadHealthKit();
    if (!HK) return false;

    try {
      try {
        await HK.requestAuthorization({ toRead: [STEP_COUNT] }); // v9
      } catch {
        await HK.requestAuthorization([
          HK.HKQuantityTypeIdentifier?.stepCount ?? STEP_COUNT,
        ]); // v8
      }

      await saveConnected(true);
      return true;
    } catch {
      return false;
    }
  },

  async getSteps(start, end) {
    const HK = loadHealthKit();
    if (!HK) return 0;

    return sumSteps(HK, start, end);
  },

  async openSettings() {
    await Linking.openSettings();
  },
};
