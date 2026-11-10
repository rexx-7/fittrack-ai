/**
 * Badges. Everything is computed from data the app already stores, so there is
 * nothing extra to save and nothing to get out of sync: delete a workout and
 * the numbers simply go back down.
 */
import { FitnessData } from './data';
import {
  currentStreak,
  longestStreak,
  prTimeline,
  restWeekdaysFromPlan,
  trainedDays,
} from './fitness';

export type BadgeGroup = 'Training' | 'Strength' | 'Nutrition' | 'Body' | 'Cardio';

export type Stats = {
  workouts: number;
  longestStreak: number;
  currentStreak: number;
  totalVolume: number;
  prCount: number;
  foodDays: number;
  proteinDays: number;
  waterDays: number;
  weighIns: number;
  measurements: number;
  photos: number;
  cardioSessions: number;
  cardioKm: number;
};

type BadgeDef = {
  id: string;
  title: string;
  description: string;
  emoji: string;
  group: BadgeGroup;
  target: number;
  stat: keyof Stats;
};

export type BadgeStatus = BadgeDef & {
  value: number;
  earned: boolean;
  /** 0 to 1 */
  progress: number;
};

export const BADGES: BadgeDef[] = [
  { id: 'first-workout', title: 'First rep', description: 'Finish your first workout', emoji: '🚀', group: 'Training', target: 1, stat: 'workouts' },
  { id: 'workouts-10', title: 'Getting serious', description: 'Finish 10 workouts', emoji: '💪', group: 'Training', target: 10, stat: 'workouts' },
  { id: 'workouts-25', title: 'Regular', description: 'Finish 25 workouts', emoji: '🔥', group: 'Training', target: 25, stat: 'workouts' },
  { id: 'workouts-50', title: 'Gym rat', description: 'Finish 50 workouts', emoji: '🏅', group: 'Training', target: 50, stat: 'workouts' },
  { id: 'workouts-100', title: 'Centurion', description: 'Finish 100 workouts', emoji: '🏆', group: 'Training', target: 100, stat: 'workouts' },
  { id: 'streak-7', title: 'One solid week', description: 'Reach a 7-day streak', emoji: '📅', group: 'Training', target: 7, stat: 'longestStreak' },
  { id: 'streak-14', title: 'Two weeks strong', description: 'Reach a 14-day streak', emoji: '⚡', group: 'Training', target: 14, stat: 'longestStreak' },
  { id: 'streak-30', title: 'Unstoppable', description: 'Reach a 30-day streak', emoji: '🌟', group: 'Training', target: 30, stat: 'longestStreak' },

  { id: 'volume-10k', title: 'Moving weight', description: 'Lift 10,000 kg in total', emoji: '🏋️', group: 'Strength', target: 10000, stat: 'totalVolume' },
  { id: 'volume-50k', title: 'Heavy hitter', description: 'Lift 50,000 kg in total', emoji: '🦍', group: 'Strength', target: 50000, stat: 'totalVolume' },
  { id: 'volume-250k', title: 'Iron legend', description: 'Lift 250,000 kg in total', emoji: '🗿', group: 'Strength', target: 250000, stat: 'totalVolume' },
  { id: 'pr-1', title: 'New heights', description: 'Set your first personal record', emoji: '📈', group: 'Strength', target: 1, stat: 'prCount' },
  { id: 'pr-10', title: 'Record breaker', description: 'Set 10 personal records', emoji: '🥇', group: 'Strength', target: 10, stat: 'prCount' },
  { id: 'pr-25', title: 'Always progressing', description: 'Set 25 personal records', emoji: '💎', group: 'Strength', target: 25, stat: 'prCount' },

  { id: 'food-7', title: 'Meal tracker', description: 'Log food on 7 different days', emoji: '🍽️', group: 'Nutrition', target: 7, stat: 'foodDays' },
  { id: 'food-30', title: 'Fuel discipline', description: 'Log food on 30 different days', emoji: '🥗', group: 'Nutrition', target: 30, stat: 'foodDays' },
  { id: 'protein-10', title: 'Protein pro', description: 'Hit your protein target on 10 days', emoji: '🥩', group: 'Nutrition', target: 10, stat: 'proteinDays' },
  { id: 'water-7', title: 'Well hydrated', description: 'Hit your water goal on 7 days', emoji: '💧', group: 'Nutrition', target: 7, stat: 'waterDays' },

  { id: 'weigh-10', title: 'Scale regular', description: 'Log your weight 10 times', emoji: '⚖️', group: 'Body', target: 10, stat: 'weighIns' },
  { id: 'measure-1', title: 'Tape measure', description: 'Log your first body measurements', emoji: '📏', group: 'Body', target: 1, stat: 'measurements' },
  { id: 'photo-1', title: 'Picture of progress', description: 'Add your first progress photo', emoji: '📸', group: 'Body', target: 1, stat: 'photos' },

  { id: 'cardio-1', title: 'Hit the road', description: 'Record your first cardio session', emoji: '👟', group: 'Cardio', target: 1, stat: 'cardioSessions' },
  { id: 'cardio-50', title: 'Distance club', description: 'Cover 50 km in cardio sessions', emoji: '🏃', group: 'Cardio', target: 50, stat: 'cardioKm' },
];

export function computeStats(
  data: FitnessData,
  today: Date = new Date(),
): Stats {
  const days = trainedDays(data.workouts);
  const rest = restWeekdaysFromPlan(data.plan);

  let totalVolume = 0;
  let workouts = 0;
  data.workouts.forEach((w) => {
    if (w.completedSets > 0) {
      workouts += 1;
      totalVolume += w.totalVolume;
    }
  });

  const foodDays = Object.values(data.food).filter(
    (d) => d.entries > 0 && d.calories > 0,
  ).length;

  // "Hit" the protein target = at least 90% of it.
  const proteinDays = Object.values(data.food).filter(
    (d) => d.protein >= data.profile.protein * 0.9,
  ).length;

  const waterDays = Object.values(data.water).filter(
    (d) => d.goal > 0 && d.amount >= d.goal,
  ).length;

  const cardioKm = data.cardio.reduce((sum, c) => sum + c.distanceKm, 0);

  return {
    workouts,
    longestStreak: longestStreak(days, rest, today),
    currentStreak: currentStreak(days, rest, today),
    totalVolume,
    prCount: prTimeline(data.workouts).length,
    foodDays,
    proteinDays,
    waterDays,
    weighIns: data.weights.length,
    measurements: data.measurements.length,
    photos: data.photoCount,
    cardioSessions: data.cardio.length,
    cardioKm,
  };
}

export function evaluateAchievements(
  data: FitnessData,
  today: Date = new Date(),
): BadgeStatus[] {
  const stats = computeStats(data, today);

  return BADGES.map((def) => {
    const value = stats[def.stat];

    return {
      ...def,
      value,
      earned: value >= def.target,
      progress: Math.max(0, Math.min(1, value / def.target)),
    };
  });
}

/** Badges earned in `after` that weren't in `before`. */
export function newlyEarned(
  before: BadgeStatus[],
  after: BadgeStatus[],
): BadgeStatus[] {
  const had = new Set(before.filter((b) => b.earned).map((b) => b.id));
  return after.filter((b) => b.earned && !had.has(b.id));
}
