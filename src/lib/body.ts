/**
 * Pure body-metrics logic: weight trends, calorie and macro suggestions, and
 * body measurements. No React, no storage.
 */
import { addDays, daysBetween, parseDateKey, toDateKey } from './dates';

/* -------------------------------------------------------------------------- */
/*  Weight                                                                    */
/* -------------------------------------------------------------------------- */

export type WeightPoint = { date: string; weight: number };

/** Clean weigh-ins, oldest first, one per day (the last one saved wins). */
export function normalizeWeights(raw: unknown): WeightPoint[] {
  if (!Array.isArray(raw)) return [];

  const byDay = new Map<string, number>();

  raw.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const r = item as Record<string, unknown>;

    const day = typeof r.date === 'string' ? toDateKey(r.date) : '';
    const weight = typeof r.weight === 'number' ? r.weight : Number(r.weight);

    if (!day || !Number.isFinite(weight) || weight <= 0) return;
    byDay.set(day, weight);
  });

  return Array.from(byDay.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, weight]) => ({ date, weight }));
}

/**
 * Trailing average over the last `windowDays` calendar days, one value per
 * point. Day-to-day water and food swings hide the real trend; this shows it.
 */
export function movingAverage(points: WeightPoint[], windowDays = 7): number[] {
  return points.map((point, i) => {
    const here = parseDateKey(point.date);
    let sum = 0;
    let count = 0;

    for (let j = i; j >= 0; j--) {
      if (daysBetween(parseDateKey(points[j].date), here) > windowDays - 1) break;
      sum += points[j].weight;
      count += 1;
    }

    return count > 0 ? sum / count : point.weight;
  });
}

/**
 * Average change in kg per week over the last `lookbackDays`, from a straight
 * line fitted through the weigh-ins. Needs at least 3 weigh-ins spread over at
 * least a week, otherwise it returns null instead of guessing.
 */
export function weeklyRate(
  points: WeightPoint[],
  today: Date = new Date(),
  lookbackDays = 28,
): number | null {
  const recent = points.filter(
    (p) => daysBetween(parseDateKey(p.date), today) <= lookbackDays,
  );
  if (recent.length < 3) return null;

  const origin = parseDateKey(recent[0].date);
  const xs = recent.map((p) => daysBetween(origin, parseDateKey(p.date)));
  const ys = recent.map((p) => p.weight);

  if (xs[xs.length - 1] < 7) return null;

  const n = xs.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - meanX) * (ys[i] - meanY);
    den += (xs[i] - meanX) ** 2;
  }

  if (den === 0) return null;
  return (num / den) * 7;
}

export type Eta = { days: number; date: Date; reached: boolean };

/**
 * When the target weight will be reached at the current rate. Null when the
 * trend is flat or heading the wrong way, or the answer is more than 3 years
 * out (which would just be noise).
 */
export function etaToTarget(
  current: number,
  target: number,
  ratePerWeek: number | null,
  today: Date = new Date(),
): Eta | null {
  const diff = target - current;

  if (Math.abs(diff) < 0.05) return { days: 0, date: today, reached: true };
  if (ratePerWeek === null) return null;
  if (Math.sign(ratePerWeek) !== Math.sign(diff)) return null;
  if (Math.abs(ratePerWeek) < 0.03) return null;

  const days = Math.round((diff / ratePerWeek) * 7);
  if (days > 1095) return null;

  return { days, date: addDays(today, days), reached: false };
}

/* -------------------------------------------------------------------------- */
/*  Calorie and macro suggestions                                             */
/* -------------------------------------------------------------------------- */

export type Sex = 'male' | 'female';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'very' | 'extra';
export type Goal = 'Muscle Gain' | 'Fat Loss' | 'Maintenance';

export const ACTIVITY_OPTIONS: {
  id: ActivityLevel;
  label: string;
  hint: string;
  factor: number;
}[] = [
  { id: 'sedentary', label: 'Mostly sitting', hint: 'Desk day, little exercise', factor: 1.2 },
  { id: 'light', label: 'Light', hint: '1-3 workouts a week', factor: 1.375 },
  { id: 'moderate', label: 'Moderate', hint: '3-5 workouts a week', factor: 1.55 },
  { id: 'very', label: 'Very active', hint: '6-7 workouts a week', factor: 1.725 },
  { id: 'extra', label: 'Athlete', hint: 'Hard training plus a physical job', factor: 1.9 },
];

export function isActivityLevel(value: unknown): value is ActivityLevel {
  return ACTIVITY_OPTIONS.some((o) => o.id === value);
}

export function isSex(value: unknown): value is Sex {
  return value === 'male' || value === 'female';
}

export type TargetInput = {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  goal: Goal;
};

export type TargetResult = {
  bmr: number;
  tdee: number;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
};

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

/**
 * Daily calories and macros from the Mifflin-St Jeor equation. These are
 * estimates to start from, not prescriptions: after 2-3 weeks, adjust to what
 * the scale actually does.
 */
export function suggestTargets(input: TargetInput): TargetResult | null {
  const { sex, age, heightCm, weightKg, activity, goal } = input;

  if (
    !(age >= 10 && age <= 100) ||
    !(heightCm >= 100 && heightCm <= 250) ||
    !(weightKg >= 25 && weightKg <= 300)
  ) {
    return null;
  }

  const factor =
    ACTIVITY_OPTIONS.find((o) => o.id === activity)?.factor ?? 1.55;

  const bmr =
    10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
  const tdee = bmr * factor;

  let calories = tdee;
  if (goal === 'Muscle Gain') calories = tdee + 350;
  if (goal === 'Fat Loss') calories = tdee - Math.min(500, tdee * 0.2);

  // Never suggest less than a commonly used safety floor.
  calories = Math.max(calories, sex === 'male' ? 1500 : 1200);
  calories = roundTo(calories, 50);

  const proteinPerKg =
    goal === 'Fat Loss' ? 2.1 : goal === 'Muscle Gain' ? 1.8 : 1.6;
  const protein = roundTo(weightKg * proteinPerKg, 5);
  const fats = roundTo(Math.max(weightKg * 0.8, (calories * 0.25) / 9), 5);
  const carbs = roundTo(Math.max(0, (calories - protein * 4 - fats * 9) / 4), 5);

  return {
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    calories,
    protein,
    carbs,
    fats,
  };
}

/* -------------------------------------------------------------------------- */
/*  Measurements                                                              */
/* -------------------------------------------------------------------------- */

export const MEASURE_SITES = [
  { key: 'chest', label: 'Chest' },
  { key: 'shoulders', label: 'Shoulders' },
  { key: 'neck', label: 'Neck' },
  { key: 'arm', label: 'Arm (flexed)' },
  { key: 'waist', label: 'Waist' },
  { key: 'hips', label: 'Hips' },
  { key: 'thigh', label: 'Thigh' },
  { key: 'calf', label: 'Calf' },
] as const;

export type MeasureKey = (typeof MEASURE_SITES)[number]['key'];

export type MeasurementEntry = {
  id: string;
  /** Local day, "YYYY-MM-DD". */
  date: string;
  values: Partial<Record<MeasureKey, number>>;
};

export function normalizeMeasurements(raw: unknown): MeasurementEntry[] {
  if (!Array.isArray(raw)) return [];

  const entries: MeasurementEntry[] = [];

  raw.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const r = item as Record<string, unknown>;

    const date = typeof r.date === 'string' ? toDateKey(r.date) : '';
    if (!date || !r.values || typeof r.values !== 'object') return;

    const values: Partial<Record<MeasureKey, number>> = {};
    const rawValues = r.values as Record<string, unknown>;

    MEASURE_SITES.forEach((site) => {
      const v = Number(rawValues[site.key]);
      if (Number.isFinite(v) && v > 0 && v < 400) values[site.key] = v;
    });

    if (Object.keys(values).length === 0) return;

    entries.push({
      id: typeof r.id === 'string' && r.id ? r.id : `measure-${index}`,
      date,
      values,
    });
  });

  return entries.sort((a, b) => a.date.localeCompare(b.date));
}

/** Every recorded value for one body site, oldest first. */
export function siteSeries(
  entries: MeasurementEntry[],
  key: MeasureKey,
): { date: string; value: number }[] {
  const series: { date: string; value: number }[] = [];

  entries.forEach((entry) => {
    const value = entry.values[key];
    if (typeof value === 'number') series.push({ date: entry.date, value });
  });

  return series;
}

/* -------------------------------------------------------------------------- */
/*  BMI and body fat                                                          */
/* -------------------------------------------------------------------------- */

export type BmiCategory = 'Underweight' | 'Healthy' | 'Overweight' | 'Obese';

/** Body mass index from kg and cm. Null when the inputs are out of range. */
export function calcBmi(weightKg: number, heightCm: number): number | null {
  if (!(weightKg >= 25 && weightKg <= 300) || !(heightCm >= 100 && heightCm <= 250)) {
    return null;
  }
  const m = heightCm / 100;
  return weightKg / (m * m);
}

/** Standard WHO adult ranges. */
export function bmiCategory(bmi: number): BmiCategory {
  if (bmi < 18.5) return 'Underweight';
  if (bmi < 25) return 'Healthy';
  if (bmi < 30) return 'Overweight';
  return 'Obese';
}

export type BodyFatInput = {
  sex: Sex;
  heightCm: number;
  neckCm: number;
  waistCm: number;
  /** Required for women only. */
  hipsCm?: number;
};

/**
 * Body fat % from tape measurements (US Navy method, metric). It is an
 * estimate, typically within a few points. Null when inputs are missing or
 * give an impossible result.
 */
export function navyBodyFat(input: BodyFatInput): number | null {
  const { sex, heightCm, neckCm, waistCm, hipsCm } = input;

  if (!(heightCm >= 100 && heightCm <= 250)) return null;
  if (!(neckCm > 0) || !(waistCm > 0)) return null;

  let pct: number;

  if (sex === 'male') {
    const diff = waistCm - neckCm;
    if (diff <= 0) return null;
    pct =
      495 / (1.0324 - 0.19077 * Math.log10(diff) + 0.15456 * Math.log10(heightCm)) - 450;
  } else {
    if (!hipsCm || !(hipsCm > 0)) return null;
    const sum = waistCm + hipsCm - neckCm;
    if (sum <= 0) return null;
    pct =
      495 / (1.29579 - 0.35004 * Math.log10(sum) + 0.221 * Math.log10(heightCm)) - 450;
  }

  if (!Number.isFinite(pct) || pct < 2 || pct > 60) return null;
  return pct;
}

/** Commonly used (ACE) body fat ranges. */
export function bodyFatCategory(pct: number, sex: Sex): string {
  const bands: [number, string][] =
    sex === 'male'
      ? [[6, 'Essential'], [14, 'Athletic'], [18, 'Fit'], [25, 'Average'], [Infinity, 'Above average']]
      : [[14, 'Essential'], [21, 'Athletic'], [25, 'Fit'], [32, 'Average'], [Infinity, 'Above average']];
  return bands.find(([max]) => pct < max)![1];
}
