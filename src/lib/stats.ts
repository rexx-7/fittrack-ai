import { PR, Workout, estimate1RM, prTimeline } from './fitness';
import { mondayOf } from './muscles';

/**
 * Numbers for the Stats screen: totals, week streak, monthly challenges,
 * the activity map, strength levels and effort. All pure functions of your
 * logged workouts.
 */
const DAY = 86400000;

/* --------------------------------- totals ---------------------------------- */

/** Workout length in seconds; estimated from the sets when no timer was running. */
export function workoutSeconds(w: Workout): number {
  return w.durationSec ?? w.completedSets * 150;
}

export type Totals = {
  workouts: number;
  sets: number;
  volume: number;
  seconds: number;
  thisMonth: number;
};

export function totals(workouts: Workout[], now: number = Date.now()): Totals {
  const d = new Date(now);
  const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  let n = 0, sets = 0, volume = 0, seconds = 0, month = 0;
  workouts.forEach((w) => {
    if (w.completedSets <= 0) return;
    n += 1;
    sets += w.completedSets;
    volume += w.totalVolume;
    seconds += workoutSeconds(w);
    if (w.time >= monthStart) month += 1;
  });
  return { workouts: n, sets, volume, seconds, thisMonth: month };
}

const COMPARISONS: [string, number][] = [
  ['blue whale', 150000],
  ['elephant', 6000],
  ['car', 1500],
  ['grand piano', 300],
  ['person', 70],
];

/** A fun size comparison for the total weight lifted. */
export function compareVolume(kg: number): string | null {
  if (kg < 70) return null;
  const hit = COMPARISONS.find(([, w]) => kg / w >= 1) ?? COMPARISONS[COMPARISONS.length - 1];
  const times = Math.max(1, Math.round(kg / hit[1]));
  return `About ${times}× a ${hit[0]}`;
}

/* --------------------------------- streak ---------------------------------- */

export const STREAK_MILESTONES = [4, 12, 26, 52, 104];

/** Weeks in a row (Monday to Sunday) with at least one workout. */
export function weekStreak(workouts: Workout[], now: number = Date.now()): { current: number; best: number } {
  const weeks = new Set<number>();
  workouts.forEach((w) => {
    if (w.completedSets > 0) weeks.add(mondayOf(w.time));
  });

  const thisWeek = mondayOf(now);
  // This week still counts if you simply have not trained yet; the streak is only broken by a missed week.
  let cursor = weeks.has(thisWeek) ? thisWeek : thisWeek - 7 * DAY;
  let current = 0;
  while (weeks.has(cursor)) {
    current += 1;
    cursor -= 7 * DAY;
  }

  const sorted = Array.from(weeks).sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  sorted.forEach((t, i) => {
    run = i > 0 && Math.round((t - sorted[i - 1]) / DAY) === 7 ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return { current, best };
}

/* ------------------------------- challenges -------------------------------- */

export type Challenge = { title: string; value: number; goal: number };

export function monthChallenges(workouts: Workout[], now: number = Date.now()): Challenge[] {
  const d = new Date(now);
  const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  let n = 0, sets = 0;
  workouts.forEach((w) => {
    if (w.time >= monthStart && w.completedSets > 0) {
      n += 1;
      sets += w.completedSets;
    }
  });
  const prs = prTimeline(workouts).filter((p) => p.time >= monthStart).length;
  return [
    { title: 'Train 12 times', value: n, goal: 12 },
    { title: 'Log 150 sets', value: sets, goal: 150 },
    { title: 'Set 2 personal records', value: prs, goal: 2 },
  ];
}

/* --------------------------------- activity -------------------------------- */

export type HeatMode = 'time' | 'volume';
export type HeatDay = { time: number; level: number; future: boolean };

/** 53 weeks x 7 days (Monday first), oldest week first, with a 0-4 level per day. */
export function activityGrid(
  workouts: Workout[],
  mode: HeatMode,
  now: number = Date.now(),
): { weeks: HeatDay[][]; months: { col: number; label: string }[] } {
  const byDay = new Map<string, number>();
  workouts.forEach((w) => {
    if (w.completedSets <= 0) return;
    const v = mode === 'time' ? workoutSeconds(w) : w.totalVolume;
    byDay.set(w.dateKey, (byDay.get(w.dateKey) ?? 0) + v);
  });
  const max = Math.max(0, ...Array.from(byDay.values()));

  const start = mondayOf(now) - 52 * 7 * DAY;
  const weeks: HeatDay[][] = [];
  const months: { col: number; label: string }[] = [];
  let lastMonth = -1;

  for (let c = 0; c < 53; c++) {
    const col: HeatDay[] = [];
    for (let r = 0; r < 7; r++) {
      const t = new Date(start + (c * 7 + r) * DAY);
      t.setHours(12, 0, 0, 0);
      const key = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
      const v = byDay.get(key) ?? 0;
      const level = v > 0 && max > 0 ? Math.max(1, Math.min(4, Math.ceil((v / max) * 4))) : 0;
      col.push({ time: t.getTime(), level, future: t.getTime() > now });
      if (r === 0 && t.getMonth() !== lastMonth) {
        lastMonth = t.getMonth();
        months.push({ col: c, label: t.toLocaleDateString(undefined, { month: 'short' }) });
      }
    }
    weeks.push(col);
  }
  return { weeks, months };
}

/* ------------------------------ recent workouts ----------------------------- */

export type RecentWorkout = {
  id: string;
  title: string;
  dateKey: string;
  seconds: number;
  sets: number;
  volume: number;
  prs: number;
};

export function recentWorkouts(workouts: Workout[], count: number): RecentWorkout[] {
  const prs: PR[] = prTimeline(workouts);
  const perWorkout = new Map<string, number>();
  prs.forEach((p) => perWorkout.set(p.workoutId, (perWorkout.get(p.workoutId) ?? 0) + 1));

  return workouts
    .filter((w) => w.completedSets > 0)
    .slice(-count)
    .reverse()
    .map((w) => ({
      id: w.id,
      title: w.day ?? 'Workout',
      dateKey: w.dateKey,
      seconds: workoutSeconds(w),
      sets: w.completedSets,
      volume: w.totalVolume,
      prs: perWorkout.get(w.id) ?? 0,
    }));
}

/* ----------------------------- strength levels ------------------------------ */

type LiftDef = {
  name: string;
  match: (n: string) => boolean;
  /** Estimated 1RM divided by body weight: lower bounds for Novice, Intermediate, Advanced, Elite. */
  steps: [number, number, number, number];
};

const has = (n: string, ...w: string[]) => w.some((x) => n.includes(x));

const LIFTS: LiftDef[] = [
  {
    name: 'Barbell Bench Press',
    match: (n) => has(n, 'bench press') && has(n, 'barbell') && !has(n, 'incline', 'decline', 'close', 'reverse', 'smith', 'wide'),
    steps: [0.5, 0.9, 1.3, 1.8],
  },
  {
    name: 'Barbell Squat',
    match: (n) => has(n, 'squat') && has(n, 'barbell') && !has(n, 'split', 'front', 'jump', 'overhead', 'zercher', 'sumo', 'sissy', 'hack', 'smith', 'bulgarian'),
    steps: [0.75, 1.25, 1.75, 2.3],
  },
  {
    name: 'Barbell Deadlift',
    match: (n) => has(n, 'deadlift') && has(n, 'barbell') && !has(n, 'romanian', 'stiff', 'single', 'sumo', 'trap', 'jefferson'),
    steps: [1.0, 1.5, 2.0, 2.6],
  },
  {
    name: 'Barbell Overhead Press',
    match: (n) => has(n, 'shoulder press', 'overhead press', 'military press') && has(n, 'barbell') && !has(n, 'behind'),
    steps: [0.35, 0.6, 0.85, 1.15],
  },
  {
    name: 'Barbell Bent Over Row',
    match: (n) => has(n, 'bent over row') && has(n, 'barbell'),
    steps: [0.5, 0.8, 1.1, 1.5],
  },
];

export const LEVEL_NAMES = ['Beginner', 'Novice', 'Intermediate', 'Advanced', 'Elite'];

export type StrengthRow = { name: string; ratio: number; level: string; e1rm: number };

/** A rough guide only: it compares your best estimated 1RM with body weight. */
export function strengthLevels(workouts: Workout[], bodyKg: number): StrengthRow[] {
  if (!(bodyKg > 0)) return [];
  const rows: StrengthRow[] = [];

  LIFTS.forEach((lift) => {
    let best = 0;
    workouts.forEach((w) =>
      w.exercises.forEach((ex) => {
        if (!lift.match(ex.name.toLowerCase())) return;
        ex.sets.forEach((s) => {
          if (s.completed && s.reps > 0 && s.kind !== 'warmup') best = Math.max(best, estimate1RM(s.weight, s.reps));
        });
      }),
    );
    if (best <= 0) return;
    const ratio = best / bodyKg;
    let idx = 0;
    lift.steps.forEach((step, i) => {
      if (ratio >= step) idx = i + 1;
    });
    rows.push({ name: lift.name, ratio, level: LEVEL_NAMES[idx], e1rm: best });
  });
  return rows;
}

/* --------------------------------- effort ---------------------------------- */

export type EffortStats = {
  rated: number;
  total: number;
  avgRir: number;
  /** Share of rated sets at RIR 3 or closer to failure (0-1). */
  hardShare: number;
  /** Sets at RIR 0, 1, 2, 3 and 4 or more. */
  buckets: number[];
  /** Average RPE per week, oldest first (higher is harder). */
  weekly: { weekStart: number; rpe: number }[];
};

export function effortStats(workouts: Workout[], sinceDays: number, now: number = Date.now()): EffortStats {
  const since = sinceDays === Infinity ? 0 : now - sinceDays * DAY;
  const buckets = [0, 0, 0, 0, 0];
  const weeks = new Map<number, { sum: number; n: number }>();
  let rated = 0, total = 0, rirSum = 0;

  workouts.forEach((w) => {
    if (w.time < since) return;
    w.exercises.forEach((ex) =>
      ex.sets.forEach((s) => {
        if (!s.completed || s.reps <= 0 || s.kind === 'warmup') return;
        total += 1;
        if (!s.effort || s.effort <= 0) return;
        rated += 1;
        const rir = Math.max(0, 10 - s.effort);
        rirSum += rir;
        buckets[Math.min(4, Math.round(rir))] += 1;
        const wk = mondayOf(w.time);
        const cur = weeks.get(wk) ?? { sum: 0, n: 0 };
        cur.sum += s.effort;
        cur.n += 1;
        weeks.set(wk, cur);
      }),
    );
  });

  const hard = buckets[0] + buckets[1] + buckets[2] + buckets[3];
  return {
    rated,
    total,
    avgRir: rated > 0 ? rirSum / rated : 0,
    hardShare: rated > 0 ? hard / rated : 0,
    buckets,
    weekly: Array.from(weeks.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([weekStart, v]) => ({ weekStart, rpe: v.sum / v.n })),
  };
}
