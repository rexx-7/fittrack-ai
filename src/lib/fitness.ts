/**
 * Pure workout analytics. No React, no storage: feed it the saved workout
 * history and it works out streaks, personal records, overload suggestions
 * and weekly numbers. Keeping it pure is what makes it easy to test.
 */
import {
  WEEKDAY_NAMES,
  addDays,
  dateKey,
  parseDateKey,
  startOfDay,
  startOfWeek,
  toDateKey,
} from './dates';

const EPS = 1e-9;

/* -------------------------------------------------------------------------- */
/*  Types                                                                     */
/* -------------------------------------------------------------------------- */

/** A warm-up set is logged but never counts towards volume, records or 1RM. */
export type SetKind = 'warmup' | 'drop';

export type SetLog = {
  weight: number;
  reps: number;
  completed: boolean;
  kind?: SetKind;
  /** Always stored as RPE (1-10). RIR is 10 minus this. */
  effort?: number;
};

export type ExerciseLog = {
  name: string;
  key: string;
  muscle: string;
  equipment?: string;
  sets: SetLog[];
};

export type Workout = {
  id: string;
  /** Original timestamp as saved. */
  date: string;
  /** Local calendar day, "YYYY-MM-DD". */
  dateKey: string;
  time: number;
  day?: string;
  exercises: ExerciseLog[];
  /** Always recomputed from the sets, never trusted from storage. */
  completedSets: number;
  totalSets: number;
  totalVolume: number;
  durationSec?: number;
  notes?: string;
};

export type NormSet = { weight: number; reps: number };

export type Plan = Record<string, string[]>;

export const MUSCLE_GROUPS = [
  'Chest',
  'Triceps',
  'Back',
  'Biceps',
  'Shoulders',
  'Abs',
  'Legs',
] as const;

/* -------------------------------------------------------------------------- */
/*  Small helpers                                                             */
/* -------------------------------------------------------------------------- */

function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function timeOf(date: string): number {
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return parseDateKey(date).getTime();
  return new Date(date).getTime();
}

/** Punctuation/case-insensitive key used to match the same exercise. */
export function exerciseKey(name: string): string {
  return String(name ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** 40 -> "40", 42.5 -> "42.5", 42.50001 -> "42.5". */
export function formatKg(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return String(Number(value.toFixed(2)));
}

export function formatVolume(value: number): string {
  return Math.round(value).toLocaleString('en-IN');
}

/* -------------------------------------------------------------------------- */
/*  Reading saved history                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Turns whatever is in storage into clean, sorted (oldest first) workouts.
 * Anything malformed is skipped rather than throwing.
 *
 * Older saves sometimes have weights typed in but nothing ticked. When a
 * legacy workout has NO ticked sets at all, its filled-in sets are treated as
 * done so that history is not lost. Newer saves (v: 2) are always strict:
 * only ticked sets count.
 */
export function normalizeHistory(raw: unknown): Workout[] {
  if (!Array.isArray(raw)) return [];

  const workouts: Workout[] = [];

  raw.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const r = item as Record<string, unknown>;

    const date = typeof r.date === 'string' ? r.date : '';
    const day = toDateKey(date);
    const time = timeOf(date);
    if (!day || !Number.isFinite(time)) return;

    const exercises: ExerciseLog[] = [];
    const rawExercises = Array.isArray(r.exercises) ? r.exercises : [];

    rawExercises.forEach((entry) => {
      if (!entry || typeof entry !== 'object') return;
      const e = entry as Record<string, unknown>;
      const name = typeof e.name === 'string' ? e.name.trim() : '';
      if (!name) return;

      const rawSets = Array.isArray(e.sets) ? e.sets : [];
      const sets: SetLog[] = [];

      rawSets.forEach((s) => {
        if (!s || typeof s !== 'object') return;
        const set = s as Record<string, unknown>;
        const effort = num(set.effort);
        sets.push({
          weight: Math.max(0, num(set.weight)),
          reps: Math.max(0, num(set.reps)),
          completed: set.completed === true,
          ...(set.kind === 'warmup' || set.kind === 'drop' ? { kind: set.kind } : {}),
          ...(effort > 0 ? { effort } : {}),
        });
      });

      exercises.push({
        name,
        key: exerciseKey(name),
        muscle: typeof e.muscle === 'string' && e.muscle ? e.muscle : 'Other',
        equipment: typeof e.equipment === 'string' ? e.equipment : undefined,
        sets,
      });
    });

    const strict = r.v === 2;
    const anyTicked = exercises.some((ex) =>
      ex.sets.some((s) => s.completed && s.reps > 0),
    );

    if (!strict && !anyTicked) {
      exercises.forEach((ex) => {
        ex.sets.forEach((s) => {
          if (s.reps > 0 && s.weight > 0) s.completed = true;
        });
      });
    }

    let completedSets = 0;
    let totalSets = 0;
    let totalVolume = 0;

    exercises.forEach((ex) => {
      ex.sets.forEach((s) => {
        totalSets += 1;
        if (s.completed && s.reps > 0) {
          completedSets += 1;
          if (s.kind !== 'warmup') totalVolume += s.weight * s.reps;
        }
      });
    });

    const durationSec = num(r.durationSec);

    workouts.push({
      id: typeof r.id === 'string' && r.id ? r.id : `history-${index}`,
      date,
      dateKey: day,
      time,
      day: typeof r.day === 'string' ? r.day : undefined,
      exercises,
      completedSets,
      totalSets,
      totalVolume,
      durationSec: durationSec > 0 ? durationSec : undefined,
      notes: typeof r.notes === 'string' && r.notes.trim() ? r.notes : undefined,
    });
  });

  return workouts.sort((a, b) => a.time - b.time);
}

/** The sets that count: ticked and with at least one rep. */
export function doneSets(exercise: ExerciseLog): SetLog[] {
  // Warm-up sets are real work, but they are not "working sets".
  return exercise.sets.filter((s) => s.completed && s.reps > 0 && s.kind !== 'warmup');
}

/** A workout counts as "trained" when at least one set was done. */
export function isTrained(workout: Workout): boolean {
  return workout.completedSets > 0;
}

/* -------------------------------------------------------------------------- */
/*  Strength maths                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Estimated one-rep max (Epley). Rep counts above 12 are capped, because the
 * formula over-estimates for high-rep sets.
 */
export function estimate1RM(weight: number, reps: number): number {
  if (!(weight > 0) || !(reps > 0)) return 0;
  if (reps === 1) return weight;
  return weight * (1 + Math.min(reps, 12) / 30);
}

export type SetSummary = {
  topWeight: number;
  /** Most reps done at the top weight. */
  topWeightReps: number;
  maxReps: number;
  best1RM: number;
  volume: number;
  totalReps: number;
};

export function summarizeSets(sets: NormSet[]): SetSummary {
  let topWeight = 0;
  let topWeightReps = 0;
  let maxReps = 0;
  let best1RM = 0;
  let volume = 0;
  let totalReps = 0;

  sets.forEach((s) => {
    volume += s.weight * s.reps;
    totalReps += s.reps;
    maxReps = Math.max(maxReps, s.reps);
    best1RM = Math.max(best1RM, estimate1RM(s.weight, s.reps));

    if (
      s.weight > topWeight + EPS ||
      (Math.abs(s.weight - topWeight) < EPS && s.reps > topWeightReps)
    ) {
      topWeight = s.weight;
      topWeightReps = s.reps;
    }
  });

  return { topWeight, topWeightReps, maxReps, best1RM, volume, totalReps };
}

export type ExerciseSession = SetSummary & {
  workoutId: string;
  date: string;
  dateKey: string;
  time: number;
  sets: NormSet[];
};

/** The same exercise can appear twice in one workout; merge those sets. */
function mergedExercises(
  workout: Workout,
): Map<string, { name: string; muscle: string; equipment?: string; sets: NormSet[] }> {
  const merged = new Map<
    string,
    { name: string; muscle: string; equipment?: string; sets: NormSet[] }
  >();

  workout.exercises.forEach((ex) => {
    const done = doneSets(ex).map((s) => ({ weight: s.weight, reps: s.reps }));
    if (done.length === 0) return;

    const existing = merged.get(ex.key);
    if (existing) {
      existing.sets.push(...done);
    } else {
      merged.set(ex.key, {
        name: ex.name,
        muscle: ex.muscle,
        equipment: ex.equipment,
        sets: done,
      });
    }
  });

  return merged;
}

/** Every session in which this exercise was done, oldest first. */
export function exerciseSessions(
  workouts: Workout[],
  key: string,
): ExerciseSession[] {
  const sessions: ExerciseSession[] = [];

  workouts.forEach((w) => {
    const entry = mergedExercises(w).get(key);
    if (!entry) return;

    sessions.push({
      ...summarizeSets(entry.sets),
      workoutId: w.id,
      date: w.date,
      dateKey: w.dateKey,
      time: w.time,
      sets: entry.sets,
    });
  });

  return sessions;
}

/** The most recent session for an exercise, optionally before a time. */
export function lastSession(
  workouts: Workout[],
  name: string,
  beforeTime: number = Number.POSITIVE_INFINITY,
): ExerciseSession | null {
  const sessions = exerciseSessions(workouts, exerciseKey(name)).filter(
    (s) => s.time < beforeTime,
  );
  return sessions.length > 0 ? sessions[sessions.length - 1] : null;
}

/** "40×10 · 40×9 · 40×8" */
export function describeSets(sets: NormSet[]): string {
  return sets
    .map((s) =>
      s.weight > 0 ? `${formatKg(s.weight)}×${s.reps}` : `${s.reps} reps`,
    )
    .join(' · ');
}

/* -------------------------------------------------------------------------- */
/*  Progressive overload                                                      */
/* -------------------------------------------------------------------------- */

export type Suggestion = {
  kind: 'increase' | 'rep' | 'hold';
  weight: number;
  reps: number;
  label: string;
};

export function parseRepRange(
  text: string | undefined,
  fallback: [number, number] = [8, 12],
): [number, number] {
  const match = /(\d+)\s*[-–]\s*(\d+)/.exec(text ?? '');
  if (!match) return fallback;

  const lo = Number(match[1]);
  const hi = Number(match[2]);
  return lo > 0 && hi >= lo ? [lo, hi] : fallback;
}

/** Smallest sensible jump for the equipment, in kg. */
export function incrementFor(equipment?: string, muscle?: string): number {
  const eq = (equipment ?? '').toLowerCase();
  const heavyMachine =
    eq.includes('barbell') ||
    eq.includes('sled') ||
    eq.includes('leverage') ||
    eq.includes('smith');

  return muscle === 'Legs' && heavyMachine ? 5 : 2.5;
}

/**
 * Double progression: fill the rep range on every set, then add weight.
 *  - Every set at the top of the range -> add weight, restart at the bottom.
 *  - Any set below the bottom of the range -> hold the weight.
 *  - Otherwise -> same weight, one more rep.
 */
export function suggestNext(
  sets: NormSet[],
  opts: { lo: number; hi: number; inc: number },
): Suggestion | null {
  const done = sets.filter((s) => s.reps > 0);
  if (done.length === 0) return null;

  const topWeight = Math.max(...done.map((s) => s.weight));

  // Bodyweight: just chase reps.
  if (topWeight <= 0) {
    const minReps = Math.min(...done.map((s) => s.reps));
    return {
      kind: 'rep',
      weight: 0,
      reps: minReps + 1,
      label: `Aim for ${minReps + 1} reps on every set`,
    };
  }

  const atTop = done.filter((s) => Math.abs(s.weight - topWeight) < EPS);
  const minReps = Math.min(...atTop.map((s) => s.reps));

  if (minReps >= opts.hi && atTop.length >= Math.min(2, done.length)) {
    const next = topWeight + opts.inc;
    return {
      kind: 'increase',
      weight: next,
      reps: opts.lo,
      label: `Add weight: ${formatKg(next)} kg × ${opts.lo}`,
    };
  }

  if (minReps < opts.lo) {
    return {
      kind: 'hold',
      weight: topWeight,
      reps: opts.lo,
      label: `Hold ${formatKg(topWeight)} kg and build to ${opts.lo}+ reps`,
    };
  }

  const nextReps = Math.min(opts.hi, minReps + 1);
  return {
    kind: 'rep',
    weight: topWeight,
    reps: nextReps,
    label: `Same weight, aim for ${nextReps} reps: ${formatKg(topWeight)} kg × ${nextReps}`,
  };
}

/* -------------------------------------------------------------------------- */
/*  Personal records                                                          */
/* -------------------------------------------------------------------------- */

export type PR = {
  workoutId: string;
  dateKey: string;
  time: number;
  exercise: string;
  key: string;
  kind: 'weight' | '1rm' | 'reps';
  value: number;
  reps: number;
  previous: number;
};

/**
 * Every personal record, in order. The first time an exercise is ever logged
 * only sets the baseline; it isn't called a PR.
 */
export function prTimeline(workouts: Workout[]): PR[] {
  const best = new Map<string, { weight: number; e1rm: number; reps: number }>();
  const prs: PR[] = [];

  workouts.forEach((w) => {
    mergedExercises(w).forEach((entry, key) => {
      const s = summarizeSets(entry.sets);
      const prev = best.get(key);

      if (prev) {
        if (s.topWeight > prev.weight + EPS) {
          prs.push({
            workoutId: w.id,
            dateKey: w.dateKey,
            time: w.time,
            exercise: entry.name,
            key,
            kind: 'weight',
            value: s.topWeight,
            reps: s.topWeightReps,
            previous: prev.weight,
          });
        } else if (s.best1RM > prev.e1rm + 0.5) {
          prs.push({
            workoutId: w.id,
            dateKey: w.dateKey,
            time: w.time,
            exercise: entry.name,
            key,
            kind: '1rm',
            value: s.best1RM,
            reps: s.topWeightReps,
            previous: prev.e1rm,
          });
        } else if (
          s.topWeight <= 0 &&
          prev.weight <= 0 &&
          s.maxReps > prev.reps
        ) {
          prs.push({
            workoutId: w.id,
            dateKey: w.dateKey,
            time: w.time,
            exercise: entry.name,
            key,
            kind: 'reps',
            value: s.maxReps,
            reps: s.maxReps,
            previous: prev.reps,
          });
        }
      }

      best.set(key, {
        weight: Math.max(prev?.weight ?? 0, s.topWeight),
        e1rm: Math.max(prev?.e1rm ?? 0, s.best1RM),
        reps: Math.max(prev?.reps ?? 0, s.maxReps),
      });
    });
  });

  return prs;
}

/** PRs set by one specific (just finished) workout. */
export function prsForWorkout(prior: Workout[], added: Workout): PR[] {
  return prTimeline([...prior, added]).filter((pr) => pr.workoutId === added.id);
}

/** What improved, without the exercise name: "97.5 kg × 12 (was 92.5 kg)". */
export function describePRDetail(pr: PR): string {
  if (pr.kind === 'weight') {
    return `${formatKg(pr.value)} kg × ${pr.reps} (was ${formatKg(pr.previous)} kg)`;
  }
  if (pr.kind === '1rm') {
    return `est. 1RM ${formatKg(Math.round(pr.value * 10) / 10)} kg (was ${formatKg(Math.round(pr.previous * 10) / 10)} kg)`;
  }
  return `${pr.value} reps (was ${pr.previous})`;
}

export function describePR(pr: PR): string {
  return `${pr.exercise}: ${describePRDetail(pr)}`;
}

export type RecordRow = {
  exercise: string;
  key: string;
  bestWeight: number;
  bestWeightReps: number;
  best1RM: number;
  dateKey: string;
  sessions: number;
};

/** The best lift per exercise, strongest estimated 1RM first. */
export function personalRecords(workouts: Workout[]): RecordRow[] {
  const rows = new Map<string, RecordRow>();

  workouts.forEach((w) => {
    mergedExercises(w).forEach((entry, key) => {
      const s = summarizeSets(entry.sets);
      const row = rows.get(key);

      if (!row) {
        rows.set(key, {
          exercise: entry.name,
          key,
          bestWeight: s.topWeight,
          bestWeightReps: s.topWeightReps,
          best1RM: s.best1RM,
          dateKey: w.dateKey,
          sessions: 1,
        });
        return;
      }

      row.sessions += 1;
      if (s.topWeight > row.bestWeight + EPS) {
        row.bestWeight = s.topWeight;
        row.bestWeightReps = s.topWeightReps;
        row.dateKey = w.dateKey;
      }
      row.best1RM = Math.max(row.best1RM, s.best1RM);
    });
  });

  return Array.from(rows.values()).sort(
    (a, b) => b.best1RM - a.best1RM || b.sessions - a.sessions,
  );
}

/* -------------------------------------------------------------------------- */
/*  Streaks and weeks                                                         */
/* -------------------------------------------------------------------------- */

export function trainedDays(workouts: Workout[]): Set<string> {
  const days = new Set<string>();
  workouts.forEach((w) => {
    if (isTrained(w)) days.add(w.dateKey);
  });
  return days;
}

/** Weekdays (0 = Sunday) with nothing planned. */
export function restWeekdaysFromPlan(plan: Plan): number[] {
  const rest: number[] = [];
  WEEKDAY_NAMES.forEach((name, index) => {
    if ((plan[name] ?? []).length === 0) rest.push(index);
  });
  return rest;
}

/**
 * Consecutive training days, ending today. Planned rest days don't break the
 * streak (they just aren't counted), and a day you haven't trained yet today
 * never breaks it.
 */
export function currentStreak(
  days: Set<string>,
  restWeekdays: number[],
  today: Date = new Date(),
): number {
  let streak = 0;
  let cursor = startOfDay(today);

  if (!days.has(dateKey(cursor))) cursor = addDays(cursor, -1);

  for (let i = 0; i < 730; i++) {
    if (days.has(dateKey(cursor))) {
      streak += 1;
    } else if (!restWeekdays.includes(cursor.getDay())) {
      break;
    }
    cursor = addDays(cursor, -1);
  }

  return streak;
}

/** The longest streak ever, using the same rules as currentStreak. */
export function longestStreak(
  days: Set<string>,
  restWeekdays: number[],
  today: Date = new Date(),
): number {
  const keys = Array.from(days).sort();
  if (keys.length === 0) return 0;

  const end = startOfDay(today);
  const todayKey = dateKey(end);
  let cursor = parseDateKey(keys[0]);
  let run = 0;
  let best = 0;

  for (let i = 0; i < 3650 && cursor.getTime() <= end.getTime(); i++) {
    const k = dateKey(cursor);

    if (days.has(k)) {
      run += 1;
      best = Math.max(best, run);
    } else if (restWeekdays.includes(cursor.getDay()) || k === todayKey) {
      // neutral
    } else {
      run = 0;
    }

    cursor = addDays(cursor, 1);
  }

  return best;
}

export type WeekStats = {
  start: Date;
  sessions: number;
  sets: number;
  volume: number;
  avgMinutes: number;
};

/**
 * Totals for the week starting at `weekStart`. Pass `spanDays` to look at only
 * the first few days of it (used to compare "this week so far" with the same
 * days of last week, which is the fair comparison mid-week).
 */
export function weekStats(
  workouts: Workout[],
  weekStart: Date,
  spanDays = 7,
): WeekStats {
  const startKey = dateKey(weekStart);
  const endKey = dateKey(addDays(weekStart, Math.max(1, spanDays) - 1));

  let sessions = 0;
  let sets = 0;
  let volume = 0;
  let minutes = 0;
  let timed = 0;

  workouts.forEach((w) => {
    if (!isTrained(w) || w.dateKey < startKey || w.dateKey > endKey) return;

    sessions += 1;
    sets += w.completedSets;
    volume += w.totalVolume;

    if (w.durationSec) {
      minutes += w.durationSec / 60;
      timed += 1;
    }
  });

  return {
    start: weekStart,
    sessions,
    sets,
    volume,
    avgMinutes: timed > 0 ? minutes / timed : 0,
  };
}

/** The last `count` weeks (Monday start), oldest first, ending this week. */
export function recentWeeks(
  workouts: Workout[],
  count: number,
  today: Date = new Date(),
): WeekStats[] {
  const thisWeek = startOfWeek(today);
  const weeks: WeekStats[] = [];

  for (let i = count - 1; i >= 0; i--) {
    weeks.push(weekStats(workouts, addDays(thisWeek, -7 * i)));
  }

  return weeks;
}

export type DayStatus = 'done' | 'today' | 'upcoming' | 'rest' | 'missed';

export type WeekDay = {
  key: string;
  label: string;
  status: DayStatus;
  isToday: boolean;
  groups: string[];
};

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** Monday to Sunday of the current week, with what happened on each day. */
export function weekDayStatuses(
  days: Set<string>,
  plan: Plan,
  today: Date = new Date(),
): WeekDay[] {
  const start = startOfWeek(today);
  const todayKey = dateKey(today);

  return DAY_LETTERS.map((label, index) => {
    const date = addDays(start, index);
    const key = dateKey(date);
    const groups = plan[WEEKDAY_NAMES[date.getDay()]] ?? [];
    const planned = groups.length > 0;

    let status: DayStatus;

    if (days.has(key)) status = 'done';
    else if (!planned) status = 'rest';
    else if (key > todayKey) status = 'upcoming';
    else if (key === todayKey) status = 'today';
    else status = 'missed';

    return { key, label, status, isToday: key === todayKey, groups };
  });
}

/** How many planned training days have already passed or are today. */
export function plannedSoFar(plan: Plan, today: Date = new Date()): number {
  const start = startOfWeek(today);
  const todayKey = dateKey(today);
  let count = 0;

  for (let i = 0; i < 7; i++) {
    const date = addDays(start, i);
    if (dateKey(date) > todayKey) break;
    if ((plan[WEEKDAY_NAMES[date.getDay()]] ?? []).length > 0) count += 1;
  }

  return count;
}

export function plannedPerWeek(plan: Plan): number {
  return WEEKDAY_NAMES.filter((name) => (plan[name] ?? []).length > 0).length;
}

/* -------------------------------------------------------------------------- */
/*  Muscle balance and heatmap                                                */
/* -------------------------------------------------------------------------- */

/** Done sets per muscle group between two day keys (inclusive). */
export function muscleSetCounts(
  workouts: Workout[],
  startKey: string,
  endKey: string,
): Record<string, number> {
  const counts: Record<string, number> = {};
  MUSCLE_GROUPS.forEach((g) => {
    counts[g] = 0;
  });

  workouts.forEach((w) => {
    if (w.dateKey < startKey || w.dateKey > endKey) return;

    w.exercises.forEach((ex) => {
      const n = doneSets(ex).length;
      if (n === 0) return;
      counts[ex.muscle] = (counts[ex.muscle] ?? 0) + n;
    });
  });

  return counts;
}

export type BalanceStatus = 'none' | 'low' | 'ontrack' | 'high';

/** Hypertrophy is usually best served by roughly 6-20 hard sets per week. */
export function balanceStatus(sets: number): BalanceStatus {
  if (sets <= 0) return 'none';
  if (sets < 6) return 'low';
  if (sets <= 20) return 'ontrack';
  return 'high';
}

export type HeatCell = { key: string; count: number; future: boolean };

/** weeks x 7 grid (Monday first), oldest week first, for a consistency map. */
export function activityGrid(
  workouts: Workout[],
  weeks: number,
  today: Date = new Date(),
): HeatCell[][] {
  const counts = new Map<string, number>();

  workouts.forEach((w) => {
    if (isTrained(w)) counts.set(w.dateKey, (counts.get(w.dateKey) ?? 0) + 1);
  });

  const thisWeek = startOfWeek(today);
  const todayKey = dateKey(today);
  const grid: HeatCell[][] = [];

  for (let w = weeks - 1; w >= 0; w--) {
    const weekStart = addDays(thisWeek, -7 * w);
    const row: HeatCell[] = [];

    for (let d = 0; d < 7; d++) {
      const key = dateKey(addDays(weekStart, d));
      row.push({ key, count: counts.get(key) ?? 0, future: key > todayKey });
    }

    grid.push(row);
  }

  return grid;
}

/* -------------------------------------------------------------------------- */
/*  Barbell plates                                                            */
/* -------------------------------------------------------------------------- */

export const DEFAULT_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];

export type PlateResult = {
  perSide: number;
  plates: number[];
  /** Weight per side that can't be made with the plates available. */
  leftover: number;
};

/** Plates to load on EACH side of the bar. Null when the bar alone is enough. */
export function platesPerSide(
  total: number,
  bar = 20,
  available: number[] = DEFAULT_PLATES,
): PlateResult | null {
  const perSide = Math.round(((total - bar) / 2) * 100) / 100;
  if (!(perSide > 0)) return null;

  const plates: number[] = [];
  let left = perSide;

  available.forEach((plate) => {
    if (!(plate > 0)) return;
    while (left + 1e-9 >= plate) {
      plates.push(plate);
      left = Math.round((left - plate) * 100) / 100;
    }
  });

  return { perSide, plates, leftover: left };
}

/** "ez barbell curl" -> "EZ Barbell Curl" (for display only). */
export function titleCase(text: string): string {
  return String(text ?? '')
    .split(' ')
    .map((word) => {
      if (word === 'ez') return 'EZ';
      return word.length > 0 ? word.charAt(0).toUpperCase() + word.slice(1) : word;
    })
    .join(' ');
}
