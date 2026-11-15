import exerciseCatalogue from '../data/exerciseCatalogue.json';
import { Workout, estimate1RM } from './fitness';

/**
 * Muscles view: sets per muscle per week against a target range, how fatigued
 * each muscle is, and how strong it is. Works only from your logged workouts.
 *
 * Each exercise is credited to its main muscle (from the exercise catalogue,
 * or a best guess for imported names). Warm-up sets never count. Recovery
 * times and set ranges are common rules of thumb, not a measurement of you.
 */
export const FINE_MUSCLES = [
  'Chest', 'Quads', 'Biceps', 'Glutes', 'Lats', 'Shoulders', 'Triceps',
  'Hamstrings', 'Upper back', 'Abs', 'Calves', 'Lower back', 'Forearms',
] as const;

export type FineMuscle = (typeof FINE_MUSCLES)[number];
export type Range = [number, number];

/** Weekly working sets that are a sensible aim for each muscle (editable in the app). */
export const DEFAULT_RANGES: Record<FineMuscle, Range> = {
  Chest: [10, 20], Quads: [8, 18], Biceps: [8, 18], Glutes: [4, 16], Lats: [10, 20],
  Shoulders: [8, 18], Triceps: [8, 18], Hamstrings: [6, 16], 'Upper back': [6, 16],
  Abs: [6, 16], Calves: [6, 16], 'Lower back': [2, 10], Forearms: [2, 10],
};

export type SetFilter = 'overview' | 'body' | 'lifts' | 'effort';

export const TARGET_TO_MUSCLE: Record<string, FineMuscle> = {
  pectorals: 'Chest', 'serratus anterior': 'Chest',
  quads: 'Quads', hamstrings: 'Hamstrings',
  glutes: 'Glutes', abductors: 'Glutes', adductors: 'Glutes',
  calves: 'Calves', lats: 'Lats',
  'upper back': 'Upper back', traps: 'Upper back', 'levator scapulae': 'Upper back',
  spine: 'Lower back', delts: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps',
  forearms: 'Forearms', abs: 'Abs',
};

const GROUP_TO_MUSCLE: Record<string, FineMuscle> = {
  Chest: 'Chest', Back: 'Lats', Shoulders: 'Shoulders', Biceps: 'Biceps',
  Triceps: 'Triceps', Abs: 'Abs', Legs: 'Quads',
};

type CatalogueRow = { name?: string; target?: string; equipment?: string };

let catalogueIndex: Map<string, { muscle: FineMuscle | null; bodyweight: boolean }> | null = null;

function nameKey(name: string): string {
  return String(name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function index() {
  if (catalogueIndex) return catalogueIndex;
  const map = new Map<string, { muscle: FineMuscle | null; bodyweight: boolean }>();
  (exerciseCatalogue as CatalogueRow[]).forEach((row) => {
    if (!row || typeof row.name !== 'string') return;
    map.set(nameKey(row.name), {
      muscle: TARGET_TO_MUSCLE[String(row.target ?? '').toLowerCase()] ?? null,
      bodyweight: String(row.equipment ?? '').toLowerCase() === 'body weight',
    });
  });
  catalogueIndex = map;
  return map;
}

/** The main muscle an exercise works, or null for things like cardio. */
export function fineMuscleOf(exerciseName: string, group: string): FineMuscle | null {
  const hit = index().get(nameKey(exerciseName));
  if (hit) return hit.muscle;

  const n = exerciseName.toLowerCase();
  if (group === 'Legs' || group === 'Other') {
    if (/(hamstring|leg curl|romanian|stiff)/.test(n)) return 'Hamstrings';
    if (/(glute|hip thrust|bridge|abduct|adduct)/.test(n)) return 'Glutes';
    if (/calf/.test(n)) return 'Calves';
  }
  if (group === 'Back') {
    if (/(shrug|face pull|rear delt)/.test(n)) return 'Upper back';
    if (/(back extension|hyperextension|good morning)/.test(n)) return 'Lower back';
  }
  return GROUP_TO_MUSCLE[group] ?? null;
}

function isBodyweightSet(name: string, weight: number): boolean {
  const hit = index().get(nameKey(name));
  if (hit) return hit.bodyweight && weight <= 0;
  return weight <= 0;
}

type FlatSet = { muscle: FineMuscle; time: number; weight: number; reps: number; effort: number; body: boolean };

/** Every working set, tagged with its muscle, ready to filter. */
function flatten(workouts: Workout[]): FlatSet[] {
  const out: FlatSet[] = [];
  workouts.forEach((w) => {
    w.exercises.forEach((ex) => {
      const muscle = fineMuscleOf(ex.name, ex.muscle);
      if (!muscle) return;
      ex.sets.forEach((s) => {
        if (!s.completed || s.reps <= 0 || s.kind === 'warmup') return;
        out.push({
          muscle, time: w.time, weight: s.weight, reps: s.reps,
          effort: s.effort ?? 0, body: isBodyweightSet(ex.name, s.weight),
        });
      });
    });
  });
  return out;
}

function passes(set: FlatSet, filter: SetFilter): boolean {
  if (filter === 'body') return set.body;
  if (filter === 'lifts') return !set.body;
  if (filter === 'effort') return set.effort >= 8;
  return true;
}

const DAY = 86400000;
const HOUR = 3600000;

export function mondayOf(time: number): number {
  const d = new Date(time);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

const blank = <T,>(make: () => T): Record<FineMuscle, T> =>
  Object.fromEntries(FINE_MUSCLES.map((m) => [m, make()])) as Record<FineMuscle, T>;

/** Working sets per muscle between `start` (inclusive) and `end` (exclusive). */
export function setsBetween(workouts: Workout[], start: number, end: number, filter: SetFilter): Record<FineMuscle, number> {
  const result = blank(() => 0);
  flatten(workouts).forEach((s) => {
    if (s.time >= start && s.time < end && passes(s, filter)) result[s.muscle] += 1;
  });
  return result;
}

/** Working sets per muscle in the week starting at `weekStart`. */
export function setsInWeek(workouts: Workout[], weekStart: number, filter: SetFilter): Record<FineMuscle, number> {
  return setsBetween(workouts, weekStart, weekStart + 7 * DAY, filter);
}

export type Period = 'week' | 'month';

/** The calendar week (Monday start) or month `offset` steps from today. */
export function periodBounds(period: Period, offset: number, now: number = Date.now()) {
  if (period === 'week') {
    const start = mondayOf(now) + offset * 7 * DAY;
    const d = new Date(start);
    // Step by calendar days so a daylight-saving change cannot shift the end.
    const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7).getTime();
    return { start, end, days: 7, label: `Week of ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` };
  }
  const base = new Date(now);
  const first = new Date(base.getFullYear(), base.getMonth() + offset, 1);
  const next = new Date(first.getFullYear(), first.getMonth() + 1, 1);
  const days = Math.round((next.getTime() - first.getTime()) / DAY);
  return {
    start: first.getTime(),
    end: next.getTime(),
    days,
    label: first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
  };
}

export type MuscleExercise = { name: string; sets: number; topWeight: number; topReps: number };

/** The exercises that trained `muscle` in a period, most sets first. */
export function exercisesFor(
  workouts: Workout[],
  muscle: FineMuscle,
  start: number,
  end: number,
  filter: SetFilter,
): MuscleExercise[] {
  const map = new Map<string, MuscleExercise & { best: number }>();
  workouts.forEach((w) => {
    if (w.time < start || w.time >= end) return;
    w.exercises.forEach((ex) => {
      if (fineMuscleOf(ex.name, ex.muscle) !== muscle) return;
      ex.sets.forEach((st) => {
        if (!st.completed || st.reps <= 0 || st.kind === 'warmup') return;
        const flat: FlatSet = {
          muscle, time: w.time, weight: st.weight, reps: st.reps,
          effort: st.effort ?? 0, body: isBodyweightSet(ex.name, st.weight),
        };
        if (!passes(flat, filter)) return;
        const cur = map.get(ex.key || ex.name) ?? { name: ex.name, sets: 0, topWeight: 0, topReps: 0, best: 0 };
        cur.sets += 1;
        const e = st.weight > 0 ? estimate1RM(st.weight, st.reps) : st.reps;
        if (e > cur.best) { cur.best = e; cur.topWeight = st.weight; cur.topReps = st.reps; }
        map.set(ex.key || ex.name, cur);
      });
    });
  });
  return Array.from(map.values())
    .map(({ name, sets, topWeight, topReps }) => ({ name, sets, topWeight, topReps }))
    .sort((a, b) => b.sets - a.sets);
}

/** Exercises planned for `muscle` across the weekly split, with planned set counts. */
export function plannedExercisesFor(sessions: unknown, muscle: FineMuscle): { name: string; sets: number }[] {
  const map = new Map<string, number>();
  if (!sessions || typeof sessions !== 'object') return [];
  Object.values(sessions as Record<string, unknown>).forEach((list) => {
    if (!Array.isArray(list)) return;
    list.forEach((ex) => {
      if (!ex || typeof ex !== 'object') return;
      const e = ex as { name?: unknown; muscle?: unknown; sets?: unknown };
      if (typeof e.name !== 'string' || !Array.isArray(e.sets)) return;
      if (fineMuscleOf(e.name, typeof e.muscle === 'string' ? e.muscle : '') !== muscle) return;
      const n = e.sets.filter((x) => !x || (x as { kind?: string }).kind !== 'warmup').length;
      if (n > 0) map.set(e.name, (map.get(e.name) ?? 0) + n);
    });
  });
  return Array.from(map.entries()).map(([name, sets]) => ({ name, sets })).sort((a, b) => b.sets - a.sets);
}

/** How tired each muscle is right now, 0 (fresh) to 1 (very tired), from recent sets. */
export function fatigueNow(
  workouts: Workout[],
  filter: SetFilter,
  now: number = Date.now(),
): Record<FineMuscle, { fatigue: number; hoursSince: number | null }> {
  const result = blank(() => ({ fatigue: 0, hoursSince: null as number | null }));
  flatten(workouts).forEach((s) => {
    if (!passes(s, filter) || s.time > now) return;
    const hours = (now - s.time) / HOUR;
    const cur = result[s.muscle];
    if (cur.hoursSince === null || hours < cur.hoursSince) cur.hoursSince = hours;
    const rec = recoveryHours(s.muscle);
    const decay = Math.max(0, 1 - hours / rec);
    cur.fatigue += decay * 0.12;
  });
  FINE_MUSCLES.forEach((m) => {
    result[m].fatigue = Math.min(1, result[m].fatigue);
  });
  return result;
}

/** Hours a muscle usually needs before it is ready to train hard again. */
export function recoveryHours(muscle: FineMuscle): number {
  if (muscle === 'Quads' || muscle === 'Glutes' || muscle === 'Hamstrings' || muscle === 'Lats' || muscle === 'Lower back') return 72;
  if (muscle === 'Chest') return 60;
  if (muscle === 'Abs' || muscle === 'Calves' || muscle === 'Forearms') return 36;
  return 48;
}

/** Best estimated 1RM in a period, and the best up to the end of that period. */
export function strengthBetween(
  workouts: Workout[],
  start: number,
  end: number,
  filter: SetFilter,
): Record<FineMuscle, { week: number; best: number }> {
  const result = blank(() => ({ week: 0, best: 0 }));
  flatten(workouts).forEach((s) => {
    if (s.time >= end || !passes(s, filter) || s.weight <= 0) return;
    const e = estimate1RM(s.weight, s.reps);
    if (e > result[s.muscle].best) result[s.muscle].best = e;
    if (s.time >= start && e > result[s.muscle].week) result[s.muscle].week = e;
  });
  return result;
}

/** Best estimated 1RM in the week, and the best up to the end of that week. */
export function strengthInWeek(
  workouts: Workout[],
  weekStart: number,
  filter: SetFilter,
): Record<FineMuscle, { week: number; best: number }> {
  return strengthBetween(workouts, weekStart, weekStart + 7 * DAY, filter);
}

/** Sets you have planned this week, from the exercises set up in the Workout tab. */
export function plannedSets(sessions: unknown): Record<FineMuscle, number> {
  const result = blank(() => 0);
  if (!sessions || typeof sessions !== 'object') return result;
  Object.values(sessions as Record<string, unknown>).forEach((list) => {
    if (!Array.isArray(list)) return;
    list.forEach((ex) => {
      if (!ex || typeof ex !== 'object') return;
      const e = ex as { name?: unknown; muscle?: unknown; sets?: unknown };
      if (typeof e.name !== 'string' || !Array.isArray(e.sets)) return;
      const muscle = fineMuscleOf(e.name, typeof e.muscle === 'string' ? e.muscle : '');
      if (!muscle) return;
      result[muscle] += e.sets.filter((s) => !s || (s as { kind?: string }).kind !== 'warmup').length;
    });
  });
  return result;
}

/** 0 (nothing) to 4 (most), for colouring the body. */
export function level(value: number, max: number): number {
  if (!(value > 0) || !(max > 0)) return 0;
  return Math.max(1, Math.min(4, Math.ceil((value / max) * 4)));
}

export function fatigueLabel(f: number): string {
  if (f < 0.08) return 'Fresh';
  if (f < 0.35) return 'Light';
  if (f < 0.7) return 'Moderate';
  return 'High';
}
