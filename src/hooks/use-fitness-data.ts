import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import { DATA_KEYS, FitnessData, parseData } from '../lib/data';
import { Report, buildReport } from '../lib/report';
import { readMany } from '../lib/storage';

export type FitnessState = {
  data: FitnessData | null;
  report: Report | null;
  loading: boolean;
  reload: () => Promise<void>;
};

/**
 * Loads everything the app has saved and turns it into one report. Reloads
 * each time the screen comes into focus, so numbers are never stale after you
 * log a workout or a meal on another tab.
 */
export function useFitnessData(): FitnessState {
  const [data, setData] = useState<FitnessData | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      const raw = await readMany(DATA_KEYS);
      setData(parseData(raw));
    } catch (error) {
      console.warn('Could not load fitness data:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const report = useMemo(
    () => (data ? buildReport(data, new Date()) : null),
    [data],
  );

  return { data, report, loading, reload };
}
