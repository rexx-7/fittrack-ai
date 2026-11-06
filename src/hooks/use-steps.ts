import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { DaySteps, Resolution, StepsProvider } from '../services/steps';
import {
  GOAL_STEP,
  PREFER_MANUAL_KEY,
  addManualSteps,
  setManualSteps,
  onStepsImported,
  clampGoal,
  dateKey,
  healthProvider,
  loadGoal,
  manualProvider,
  readWeek,
  resolveSource,
  saveConnected,
  saveGoal,
  DEFAULT_GOAL,
} from '../services/steps';

export type StepsStatus = 'loading' | 'ready' | 'needs-connect' | 'denied';

export type StepsState = {
  status: StepsStatus;
  /** 'health' = Apple Health / Health Connect, 'manual' = typed in by hand. */
  mode: 'health' | 'manual';
  sourceLabel: string;
  /** Why health data isn't being used (shown quietly under manual entry). */
  note?: string;
  /** Last refresh problem, if any. Old numbers stay on screen. */
  error?: string;
  today: number;
  week: DaySteps[];
  goal: number;
  lastSynced: Date | null;
  /** The user chose to type steps in by hand instead of connecting health data. */
  preferManual?: boolean;
};

const INITIAL: StepsState = {
  status: 'loading',
  mode: 'manual',
  sourceLabel: '',
  today: 0,
  week: [],
  goal: DEFAULT_GOAL,
  lastSynced: null,
};

const REFRESH_EVERY_MS = 60_000;

/**
 * Steps for today and the last week, from Apple Health / Health Connect when
 * connected and available, otherwise from manual entry.
 */
export function useSteps() {
  const [state, setState] = useState<StepsState>(INITIAL);

  const active = useRef<StepsProvider | null>(null); // where numbers come from
  const pending = useRef<StepsProvider | null>(null); // available, not connected
  const busy = useRef(false);
  const mounted = useRef(true);
  const goalRef = useRef(DEFAULT_GOAL);

  const patch = useCallback((next: Partial<StepsState>) => {
    if (mounted.current) setState((s) => ({ ...s, ...next }));
  }, []);

  const refresh = useCallback(async () => {
    const provider = active.current;
    if (!provider || busy.current) return;

    busy.current = true;

    try {
      const week = await readWeek(provider);

      patch({
        status: 'ready',
        error: undefined,
        week,
        today: week[week.length - 1]?.steps ?? 0,
        lastSynced: new Date(),
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Could not read steps.';

      // Keep showing the last good numbers; just flag the problem.
      if (mounted.current) {
        setState((s) => ({
          ...s,
          status: s.week.length ? s.status : 'ready',
          error: message,
        }));
      }
    } finally {
      busy.current = false;
    }
  }, [patch]);

  // Decide where steps come from, once.
  useEffect(() => {
    mounted.current = true;

    (async () => {
      const goal = await loadGoal();
      goalRef.current = goal;

      const preferManual =
        (await AsyncStorage.getItem(PREFER_MANUAL_KEY).catch(() => null)) === '1';

      const source: Resolution = preferManual
        ? { kind: 'manual', note: 'Entering steps by hand until Apple Health is available in this build.' }
        : await resolveSource(healthProvider);
      if (!mounted.current) return;

      if (source.kind === 'health') {
        active.current = source.provider;
        patch({ goal, mode: 'health', sourceLabel: source.provider.label });
      } else if (source.kind === 'needs-connect') {
        pending.current = source.health;
        patch({
          goal,
          status: 'needs-connect',
          mode: 'health',
          sourceLabel: source.health.label,
        });
        return;
      } else {
        active.current = manualProvider;
        patch({
          goal,
          mode: 'manual',
          sourceLabel: manualProvider.label,
          note: source.note,
          preferManual,
        });
      }

      await refresh();
    })();

    return () => {
      mounted.current = false;
    };
  }, [patch, refresh]);

  // Keep it fresh while the screen is showing and when the app comes back.
  useFocusEffect(
    useCallback(() => {
      refresh();

      const timer = setInterval(refresh, REFRESH_EVERY_MS);
      const sub = AppState.addEventListener('change', (next) => {
        if (next === 'active') refresh();
      });

      return () => {
        clearInterval(timer);
        sub.remove();
      };
    }, [refresh]),
  );

  const connect = useCallback(async () => {
    const health = pending.current ?? healthProvider;
    if (!health) return;

    patch({ status: 'loading' });

    const ok = await health.requestPermission();

    if (!ok) {
      pending.current = health;
      patch({ status: 'denied', note: health.lastError });
      return;
    }

    await saveConnected(true);

    active.current = health;
    pending.current = null;
    patch({ mode: 'health', sourceLabel: health.label, note: undefined });

    await refresh();
  }, [patch, refresh]);

  // Lets people keep using the app when health data can't be connected.
  const useManual = useCallback(async (note?: string) => {
    await AsyncStorage.setItem(PREFER_MANUAL_KEY, '1').catch(() => {});

    active.current = manualProvider;
    patch({
      status: 'ready',
      mode: 'manual',
      sourceLabel: manualProvider.label,
      note:
        typeof note === 'string'
          ? note
          : 'Entering steps by hand until Apple Health is available in this build.',
      preferManual: true,
    });

    busy.current = false;
    await refresh();
  }, [patch, refresh]);

  const useHealth = useCallback(async () => {
    if (!healthProvider) return;

    await AsyncStorage.removeItem(PREFER_MANUAL_KEY).catch(() => {});

    active.current = null;
    pending.current = healthProvider;
    patch({
      status: 'needs-connect',
      mode: 'health',
      sourceLabel: healthProvider.label,
      note: undefined,
      preferManual: false,
    });
  }, [patch]);

  const openSettings = useCallback(async () => {
    const health = pending.current ?? active.current ?? healthProvider;
    await health?.openSettings?.();
  }, []);

  const addManual = useCallback(
    async (amount: number) => {
      await addManualSteps(dateKey(new Date()), amount);
      busy.current = false;
      await refresh();
    },
    [refresh],
  );

  const setManual = useCallback(
    async (total: number) => {
      await setManualSteps(dateKey(new Date()), total);
      busy.current = false;
      await refresh();
    },
    [refresh],
  );

  // Steps sent in by the Shortcut link (fittrackai://steps?count=...).
  useEffect(
    () =>
      onStepsImported((steps) => {
        const at = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

        if (steps === null) {
          // The link arrived without a number: say so, and leave the current source alone.
          patch({
            note: `The Shortcut opened the app at ${at} but sent no step count. In the Shortcut, check that the link ends with count= followed by the blue Sum tag.`,
          });
          return;
        }

        void useManual(
          `Updated from your Shortcut at ${at}: ${steps.toLocaleString('en-IN')} steps.`,
        );
      }),
    [useManual, patch],
  );

  const changeGoal = useCallback(
    (direction: 1 | -1) => {
      const next = clampGoal(goalRef.current + direction * GOAL_STEP);
      goalRef.current = next;
      patch({ goal: next });
      saveGoal(next);
    },
    [patch],
  );

  return { ...state, connect, openSettings, refresh, addManual, setManual, changeGoal, useManual, useHealth };
}
