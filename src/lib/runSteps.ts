import AsyncStorage from '@react-native-async-storage/async-storage';

import { KEYS } from './keys';
import { healthProvider } from '../services/steps';
import type { CardioSession, CardioType } from '../services/cardio';

/** Activities where counting steps makes sense. */
export const STEP_TYPES: CardioType[] = ['Walking', 'Running', 'Hiking', 'Treadmill'];
export const countsSteps = (type: CardioType) => STEP_TYPES.includes(type);

const DEFAULT_HEIGHT_CM = 170;

/** Height from the profile (cm), used to guess stride length. */
export async function loadHeightCm(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(KEYS.profile);
    const h = Number(raw ? JSON.parse(raw).height : NaN);
    return Number.isFinite(h) && h >= 100 && h <= 230 ? h : DEFAULT_HEIGHT_CM;
  } catch {
    return DEFAULT_HEIGHT_CM;
  }
}

/** Stride length in metres for an activity, from height. */
export function strideMetres(type: CardioType, heightCm: number): number {
  const h = heightCm / 100;
  if (type === 'Running') return h * 0.65;
  if (type === 'Hiking') return h * 0.38;
  return h * 0.415; // walking / treadmill
}

/** Steps worked out from distance. Used when no pedometer / health data is available. */
export function estimateSteps(type: CardioType, distanceM: number, heightCm: number): number {
  if (!countsSteps(type) || distanceM <= 0) return 0;
  return Math.round(distanceM / strideMetres(type, heightCm));
}

/**
 * Steps for a session. Prefers the phone / watch (Apple Health, Health Connect)
 * and falls back to a distance-based estimate, so a number always shows.
 */
export async function readSessionSteps(
  session: Pick<CardioSession, 'type' | 'startedAt' | 'stepsFrom' | 'distanceM'>,
  endAt: number,
  heightCm: number,
): Promise<number> {
  if (!countsSteps(session.type)) return 0;
  const estimate = estimateSteps(session.type, session.distanceM, heightCm);
  const from = session.stepsFrom ?? session.startedAt;

  if (healthProvider) {
    try {
      const allowed = await healthProvider.hasPermission();
      if (allowed) {
        const measured = Math.max(0, Math.round(await healthProvider.getSteps(new Date(from), new Date(endAt))));
        // Health data can lag a few minutes behind; if it is far below the estimate, trust the estimate.
        if (measured > 0 && (estimate === 0 || measured >= estimate * 0.6)) return measured;
      }
    } catch {
      // fall through to the estimate
    }
  }
  return estimate;
}
