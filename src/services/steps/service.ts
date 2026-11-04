import { lastNDays } from './dates';
import type { DaySteps, StepsProvider } from './types';

export type Resolution =
  /** Health data is connected — read from it. */
  | { kind: 'health'; provider: StepsProvider }
  /** Available on this device, but the user hasn't connected it yet. */
  | { kind: 'needs-connect'; health: StepsProvider }
  /** No health integration here (web, Expo Go, not installed) — manual entry. */
  | { kind: 'manual'; note?: string };

export async function resolveSource(
  health: StepsProvider | null,
): Promise<Resolution> {
  if (!health) return { kind: 'manual' };

  let availability: Awaited<ReturnType<StepsProvider['availability']>>;
  try {
    availability = await health.availability();
  } catch (error) {
    availability = {
      available: false,
      reason: error instanceof Error ? error.message : 'Health data is unavailable.',
    };
  }

  if (!availability.available) {
    return { kind: 'manual', note: availability.reason };
  }

  let allowed = false;
  try {
    allowed = await health.hasPermission();
  } catch {
    allowed = false;
  }

  return allowed
    ? { kind: 'health', provider: health }
    : { kind: 'needs-connect', health };
}

/** Steps for each of the last `days` days, oldest first, ending with today. */
export async function readWeek(
  provider: StepsProvider,
  now: Date = new Date(),
  days = 7,
): Promise<DaySteps[]> {
  return Promise.all(
    lastNDays(days, now).map(async (day) => ({
      key: day.key,
      ts: day.start.getTime(),
      steps: Math.max(0, Math.round(await provider.getSteps(day.start, day.end))),
    })),
  );
}

// Rough estimates only: they vary with height, weight and pace.
const STRIDE_METRES = 0.762;
const KCAL_PER_STEP = 0.04;

export function estimateDistanceKm(steps: number): number {
  return (steps * STRIDE_METRES) / 1000;
}

export function estimateKcal(steps: number): number {
  return steps * KCAL_PER_STEP;
}
