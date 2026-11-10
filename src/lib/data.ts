/**
 * Turns the raw strings saved by the different screens into one typed,
 * validated bundle. Every parser is tolerant: bad or missing data falls back
 * to a sensible default instead of throwing.
 */
import {
  ActivityLevel,
  Goal,
  MeasurementEntry,
  Sex,
  WeightPoint,
  isActivityLevel,
  isSex,
  normalizeMeasurements,
  normalizeWeights,
} from './body';
import { WEEKDAY_NAMES, dateKey, toDateKey } from './dates';
import { Plan, Workout, normalizeHistory } from './fitness';
import { HabitsState, normalizeHabits } from './habits';
import { KEYS } from './keys';

/* -------------------------------------------------------------------------- */
/*  Types                                                                     */
/* -------------------------------------------------------------------------- */

export type ProfileLite = {
  name: string;
  age: number;
  heightCm: number;
  currentWeight: number;
  targetWeight: number;
  goal: Goal;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  sex: Sex | null;
  activity: ActivityLevel;
};

export type FoodDay = {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  entries: number;
};

export type WaterDay = { amount: number; goal: number };

export type CardioLite = {
  dateKey: string;
  type: string;
  minutes: number;
  distanceKm: number;
  calories: number;
};

export type FitnessData = {
  profile: ProfileLite;
  plan: Plan;
  workouts: Workout[];
  weights: WeightPoint[];
  food: Record<string, FoodDay>;
  water: Record<string, WaterDay>;
  cardio: CardioLite[];
  measurements: MeasurementEntry[];
  habits: HabitsState;
  photoCount: number;
};

/* -------------------------------------------------------------------------- */
/*  Defaults                                                                  */
/* -------------------------------------------------------------------------- */

export const DEFAULT_PLAN: Plan = {
  Monday: ['Chest', 'Triceps'],
  Tuesday: ['Back', 'Biceps'],
  Wednesday: ['Shoulders', 'Abs'],
  Thursday: ['Chest', 'Triceps'],
  Friday: ['Back', 'Biceps'],
  Saturday: ['Legs', 'Shoulders'],
  Sunday: [],
};

export const DEFAULT_PROFILE_LITE: ProfileLite = {
  name: '',
  age: 21,
  heightCm: 175,
  currentWeight: 57,
  targetWeight: 70,
  goal: 'Muscle Gain',
  calories: 2900,
  protein: 110,
  carbs: 380,
  fats: 90,
  sex: null,
  activity: 'moderate',
};

export function emptyData(overrides: Partial<FitnessData> = {}): FitnessData {
  return {
    profile: { ...DEFAULT_PROFILE_LITE },
    plan: { ...DEFAULT_PLAN },
    workouts: [],
    weights: [],
    food: {},
    water: {},
    cardio: [],
    measurements: [],
    habits: { items: [], log: {} },
    photoCount: 0,
    ...overrides,
  };
}

/** Every storage key parseData() reads. */
export const DATA_KEYS: string[] = [
  KEYS.profile,
  KEYS.plan,
  KEYS.history,
  KEYS.weight,
  KEYS.food,
  KEYS.water,
  KEYS.waterHistory,
  KEYS.cardio,
  KEYS.measurements,
  KEYS.habits,
  KEYS.photosIndex,
];

/* -------------------------------------------------------------------------- */
/*  Parsers                                                                   */
/* -------------------------------------------------------------------------- */

function parseJson(text: string | null | undefined): unknown {
  if (typeof text !== 'string' || text === '') return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function positive(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function parseProfile(raw: unknown): ProfileLite {
  const base = DEFAULT_PROFILE_LITE;
  if (!raw || typeof raw !== 'object') return { ...base };
  const r = raw as Record<string, unknown>;

  const goal: Goal =
    r.fitnessGoal === 'Fat Loss' ||
    r.fitnessGoal === 'Maintenance' ||
    r.fitnessGoal === 'Muscle Gain'
      ? r.fitnessGoal
      : base.goal;

  return {
    name: typeof r.name === 'string' ? r.name.trim() : '',
    age: positive(r.age, base.age),
    heightCm: positive(r.height, base.heightCm),
    currentWeight: positive(r.currentWeight, base.currentWeight),
    targetWeight: positive(r.targetWeight, base.targetWeight),
    goal,
    calories: positive(r.calories, base.calories),
    protein: positive(r.protein, base.protein),
    carbs: positive(r.carbs, base.carbs),
    fats: positive(r.fats, base.fats),
    sex: isSex(r.sex) ? r.sex : null,
    activity: isActivityLevel(r.activity) ? r.activity : base.activity,
  };
}

export function parsePlan(raw: unknown): Plan {
  const plan: Plan = { ...DEFAULT_PLAN };
  if (!raw || typeof raw !== 'object') return plan;
  const r = raw as Record<string, unknown>;

  WEEKDAY_NAMES.forEach((day) => {
    const groups = r[day];
    if (Array.isArray(groups)) {
      plan[day] = groups.filter((g): g is string => typeof g === 'string');
    }
  });

  return plan;
}

/** Calories and macros per day. An entry's values are per serving. */
export function foodByDay(raw: unknown): Record<string, FoodDay> {
  const days: Record<string, FoodDay> = {};
  if (!Array.isArray(raw)) return days;

  raw.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const e = item as Record<string, unknown>;

    const day = typeof e.date === 'string' ? toDateKey(e.date) : '';
    if (!day) return;

    const rawQuantity = Number(e.quantity);
    const quantity = Number.isFinite(rawQuantity) ? Math.max(0, rawQuantity) : 1;
    const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

    const entry = days[day] ?? {
      calories: 0,
      protein: 0,
      carbs: 0,
      fats: 0,
      entries: 0,
    };

    entry.calories += n(e.calories) * quantity;
    entry.protein += n(e.protein) * quantity;
    entry.carbs += n(e.carbs) * quantity;
    entry.fats += n(e.fats) * quantity;
    entry.entries += 1;
    days[day] = entry;
  });

  return days;
}

export function normalizeWater(
  history: unknown,
  today: unknown,
): Record<string, WaterDay> {
  const water: Record<string, WaterDay> = {};

  if (history && typeof history === 'object' && !Array.isArray(history)) {
    Object.entries(history as Record<string, unknown>).forEach(([day, v]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !v || typeof v !== 'object') return;
      const o = v as Record<string, unknown>;
      const amount = Number(o.amount);
      const goal = Number(o.goal);
      if (Number.isFinite(amount) && amount >= 0 && Number.isFinite(goal) && goal > 0) {
        water[day] = { amount, goal };
      }
    });
  }

  // The existing water log holds today's live value, so it wins.
  if (today && typeof today === 'object') {
    const t = today as Record<string, unknown>;
    const day = typeof t.date === 'string' ? toDateKey(t.date) : '';
    const amount = Number(t.amount);
    const goal = Number(t.goal);

    if (day && Number.isFinite(amount) && amount >= 0) {
      water[day] = {
        amount,
        goal: Number.isFinite(goal) && goal > 0 ? goal : (water[day]?.goal ?? 3000),
      };
    }
  }

  return water;
}

export function normalizeCardio(raw: unknown): CardioLite[] {
  if (!Array.isArray(raw)) return [];

  const sessions: CardioLite[] = [];

  raw.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const s = item as Record<string, unknown>;

    const startedAt = Number(s.startedAt);
    if (!Number.isFinite(startedAt) || startedAt <= 0) return;

    const elapsedMs = Number(s.elapsedBeforePause);
    const endedAt = Number(s.endedAt);

    let minutes = 0;
    if (Number.isFinite(elapsedMs) && elapsedMs > 0) minutes = elapsedMs / 60000;
    else if (Number.isFinite(endedAt) && endedAt > startedAt) {
      minutes = (endedAt - startedAt) / 60000;
    }

    const distanceM = Number(s.distanceM);
    const calories = Number(s.calories);

    sessions.push({
      dateKey: dateKey(new Date(startedAt)),
      type: typeof s.type === 'string' ? s.type : 'Cardio',
      minutes: Math.max(0, minutes),
      distanceKm: Number.isFinite(distanceM) ? Math.max(0, distanceM) / 1000 : 0,
      calories: Number.isFinite(calories) ? Math.max(0, calories) : 0,
    });
  });

  return sessions;
}

/** All raw storage strings (from DATA_KEYS) into one typed bundle. */
export function parseData(raw: Record<string, string | null>): FitnessData {
  const photos = parseJson(raw[KEYS.photosIndex]);

  return {
    profile: parseProfile(parseJson(raw[KEYS.profile])),
    plan: parsePlan(parseJson(raw[KEYS.plan])),
    workouts: normalizeHistory(parseJson(raw[KEYS.history])),
    weights: normalizeWeights(parseJson(raw[KEYS.weight])),
    food: foodByDay(parseJson(raw[KEYS.food])),
    water: normalizeWater(
      parseJson(raw[KEYS.waterHistory]),
      parseJson(raw[KEYS.water]),
    ),
    cardio: normalizeCardio(parseJson(raw[KEYS.cardio])),
    measurements: normalizeMeasurements(parseJson(raw[KEYS.measurements])),
    habits: normalizeHabits(parseJson(raw[KEYS.habits])),
    photoCount: Array.isArray(photos) ? photos.length : 0,
  };
}
