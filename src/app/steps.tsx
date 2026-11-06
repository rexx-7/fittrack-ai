import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import {
  PREFER_MANUAL_KEY,
  dateKey,
  emitStepsImported,
  parseStepCount,
  setManualSteps,
} from '../services/steps';

/**
 * Landing page for the Shortcut link:  fittrackai://steps?count=8234
 *
 * The Shortcut reads today's steps from Apple Health (which Shortcuts is
 * allowed to do) and opens this link. We save the number as today's total,
 * tell the Steps card, and go back to Home.
 */
export default function StepsImport() {
  const { count } = useLocalSearchParams<{ count?: string | string[] }>();
  const router = useRouter();

  useEffect(() => {
    let alive = true;

    (async () => {
      const steps = parseStepCount(count);

      if (steps !== null) {
        await setManualSteps(dateKey(new Date()), steps);
        await AsyncStorage.setItem(PREFER_MANUAL_KEY, '1').catch(() => {});
      }

      // Always tell the Steps card, so it can say what it received (or didn't).
      emitStepsImported(steps);

      if (alive) router.replace('/');
    })();

    return () => {
      alive = false;
    };
  }, [count, router]);

  return <View style={{ flex: 1 }} />;
}
