import { Linking } from 'react-native';

import type { StepsProvider } from './types';

/**
 * Health Connect (Android's shared health store).
 *
 * Watches and fitness apps — Samsung Health / Galaxy Watch, Fitbit / Pixel
 * Watch, Garmin Connect, and others — write their steps into Health Connect
 * once the user turns that sync on. `aggregateRecord` returns a total that
 * Health Connect has already de-duplicated across sources (using the app
 * priority list the user controls in Health Connect), so we never add records
 * up ourselves.
 *
 * Library: react-native-health-connect. This is the ONLY file that touches it.
 */

const PERMISSIONS = [{ accessType: 'read', recordType: 'Steps' }] as const;
const PLAY_STORE_URL = 'market://details?id=com.google.android.apps.healthdata';

function loadHealthConnect(): any | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-health-connect');
  } catch {
    return null;
  }
}

function hasStepsRead(granted: any): boolean {
  return (
    Array.isArray(granted) &&
    granted.some((p) => p?.recordType === 'Steps' && p?.accessType === 'read')
  );
}

async function ready(HC: any): Promise<boolean> {
  try {
    return !!(await HC.initialize());
  } catch {
    return false;
  }
}

export const healthProvider: StepsProvider = {
  source: 'healthconnect',
  label: 'Health Connect',

  async availability() {
    const HC = loadHealthConnect();

    if (!HC) {
      return {
        available: false,
        reason:
          'Health Connect needs a development build of the app (it does not work in Expo Go).',
      };
    }

    try {
      const status = await HC.getSdkStatus();
      const S = HC.SdkAvailabilityStatus;

      if (status === S?.SDK_AVAILABLE) return { available: true };

      if (status === S?.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) {
        return {
          available: false,
          reason: 'Health Connect needs an update. Update it from the Play Store, then reopen the app.',
        };
      }

      return {
        available: false,
        reason: 'Health Connect is not installed on this phone. Install it from the Play Store to sync your watch.',
      };
    } catch {
      return { available: false, reason: 'Health Connect is not available on this phone.' };
    }
  },

  // Android reports this truthfully.
  async hasPermission() {
    const HC = loadHealthConnect();
    if (!HC || !(await ready(HC))) return false;

    try {
      return hasStepsRead(await HC.getGrantedPermissions());
    } catch {
      return false;
    }
  },

  async requestPermission() {
    const HC = loadHealthConnect();
    if (!HC || !(await ready(HC))) return false;

    try {
      return hasStepsRead(await HC.requestPermission([...PERMISSIONS]));
    } catch {
      return false;
    }
  },

  async getSteps(start, end) {
    const HC = loadHealthConnect();
    if (!HC || !(await ready(HC))) return 0;

    const result = await HC.aggregateRecord({
      recordType: 'Steps',
      timeRangeFilter: {
        operator: 'between',
        startTime: start.toISOString(),
        endTime: end.toISOString(),
      },
    });

    return Number(result?.COUNT_TOTAL ?? 0) || 0;
  },

  async openSettings() {
    const HC = loadHealthConnect();

    try {
      if (HC?.openHealthConnectSettings) {
        await HC.openHealthConnectSettings();
        return;
      }
    } catch {
      /* fall through to the Play Store */
    }

    await Linking.openURL(PLAY_STORE_URL).catch(() => Linking.openSettings());
  },
};
