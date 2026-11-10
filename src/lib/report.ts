/**
 * Builds everything the Home and Insights screens show from one FitnessData
 * bundle. Pure: the same data and date always give the same report.
 */
import { BadgeStatus, evaluateAchievements } from './achievements';
import { Eta, etaToTarget, movingAverage, weeklyRate } from './body';
import { Insight, buildInsights } from './coach';
import { FitnessData } from './data';
import {
  addDays,
  dateKey,
  daysBetween,
  parseDateKey,
  startOfDay,
  startOfWeek,
} from './dates';
import {
  HeatCell,
  PR,
  RecordRow,
  WeekDay,
  WeekStats,
  activityGrid,
  currentStreak,
  longestStreak,
  muscleSetCounts,
  personalRecords,
  plannedPerWeek,
  plannedSoFar,
  prTimeline,
  restWeekdaysFromPlan,
  trainedDays,
  weekDayStatuses,
  weekStats,
} from './fitness';

export type DayNutrition = {
  key: string;
  calories: number;
  protein: number;
  logged: boolean;
};

export type DayWater = {
  key: string;
  amount: number;
  goal: number;
  met: boolean;
  logged: boolean;
};

export type WeightSummary = {
  current: number | null;
  start: number | null;
  target: number;
  /** Total change since the first weigh-in. */
  change: number | null;
  ratePerWeek: number | null;
  eta: Eta | null;
  /** 0 to 100, how far from the first weigh-in to the target. */
  progressPct: number;
};

export type Report = {
  today: Date;
  trainedCount: number;
  streak: number;
  longest: number;
  weekDays: WeekDay[];
  thisWeek: WeekStats;
  lastWeek: WeekStats;
  plannedWeek: number;
  plannedToDate: number;
  /** This week so far vs the same days last week; null until you have lifted this week and there is a baseline. */
  volumeDeltaPct: number | null;
  prs: PR[];
  /** PRs from the last 7 days, newest first. */
  recentPRs: PR[];
  records: RecordRow[];
  muscleSets7: Record<string, number>;
  heat: HeatCell[][];
  insights: Insight[];
  badges: BadgeStatus[];
  earnedCount: number;
  nutrition7: {
    days: DayNutrition[];
    avgCalories: number;
    avgProtein: number;
    loggedDays: number;
  };
  water7: { days: DayWater[]; metDays: number; loggedDays: number };
  weight: WeightSummary;
  cardioWeek: { sessions: number; minutes: number; km: number };
};

export function buildReport(data: FitnessData, today: Date = new Date()): Report {
  const todayStart = startOfDay(today);
  const todayKey = dateKey(todayStart);
  const weekStart = startOfWeek(today);

  const days = trainedDays(data.workouts);
  const rest = restWeekdaysFromPlan(data.plan);

  const thisWeek = weekStats(data.workouts, weekStart);
  const lastWeek = weekStats(data.workouts, addDays(weekStart, -7));

  // Fair mid-week comparison: same number of days from each week.
  const elapsed = ((today.getDay() + 6) % 7) + 1;
  const lastSamePeriod = weekStats(data.workouts, addDays(weekStart, -7), elapsed);
  const thisSoFar = weekStats(data.workouts, weekStart, elapsed);
  // Only once you've lifted this week: "-100%" on a Monday morning is noise.
  const volumeDeltaPct =
    lastSamePeriod.volume > 0 && thisSoFar.volume > 0
      ? Math.round(
          ((thisSoFar.volume - lastSamePeriod.volume) / lastSamePeriod.volume) * 100,
        )
      : null;

  const prs = prTimeline(data.workouts);
  const recentPRs = prs
    .filter((pr) => daysBetween(parseDateKey(pr.dateKey), todayStart) <= 7)
    .reverse();

  const sevenAgo = dateKey(addDays(todayStart, -6));

  // Nutrition: the last 7 days, today included, oldest first.
  const nutritionDays: DayNutrition[] = [];
  for (let i = 6; i >= 0; i--) {
    const key = dateKey(addDays(todayStart, -i));
    const d = data.food[key];
    nutritionDays.push({
      key,
      calories: d ? d.calories : 0,
      protein: d ? d.protein : 0,
      logged: !!d && d.entries > 0,
    });
  }
  const loggedNutrition = nutritionDays.filter((d) => d.logged);
  const mean = (values: number[]) =>
    values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;

  const waterDays: DayWater[] = [];
  for (let i = 6; i >= 0; i--) {
    const key = dateKey(addDays(todayStart, -i));
    const d = data.water[key];
    waterDays.push({
      key,
      amount: d ? d.amount : 0,
      goal: d ? d.goal : 0,
      met: !!d && d.goal > 0 && d.amount >= d.goal,
      logged: !!d,
    });
  }

  // Weight.
  const weights = data.weights;
  const current = weights.length > 0 ? weights[weights.length - 1].weight : null;
  const start = weights.length > 0 ? weights[0].weight : null;
  const target = data.profile.targetWeight;
  const rate = weights.length >= 3 ? weeklyRate(weights, today) : null;

  let progressPct = 0;
  if (current !== null && start !== null && Math.abs(target - start) > 0.01) {
    progressPct = Math.max(
      0,
      Math.min(100, ((current - start) / (target - start)) * 100),
    );
  }

  const cardioThisWeek = data.cardio.filter(
    (c) => c.dateKey >= dateKey(weekStart) && c.dateKey <= todayKey,
  );

  const badges = evaluateAchievements(data, today);

  return {
    today,
    trainedCount: data.workouts.filter((w) => w.completedSets > 0).length,
    streak: currentStreak(days, rest, today),
    longest: longestStreak(days, rest, today),
    weekDays: weekDayStatuses(days, data.plan, today),
    thisWeek,
    lastWeek,
    plannedWeek: plannedPerWeek(data.plan),
    plannedToDate: plannedSoFar(data.plan, today),
    volumeDeltaPct,
    prs,
    recentPRs,
    records: personalRecords(data.workouts),
    muscleSets7: muscleSetCounts(data.workouts, sevenAgo, todayKey),
    heat: activityGrid(data.workouts, 12, today),
    insights: buildInsights(data, today),
    badges,
    earnedCount: badges.filter((b) => b.earned).length,
    nutrition7: {
      days: nutritionDays,
      avgCalories: Math.round(mean(loggedNutrition.map((d) => d.calories))),
      avgProtein: Math.round(mean(loggedNutrition.map((d) => d.protein))),
      loggedDays: loggedNutrition.length,
    },
    water7: {
      days: waterDays,
      metDays: waterDays.filter((d) => d.met).length,
      loggedDays: waterDays.filter((d) => d.logged).length,
    },
    weight: {
      current,
      start,
      target,
      change: current !== null && start !== null ? current - start : null,
      ratePerWeek: rate,
      eta: current !== null ? etaToTarget(current, target, rate, today) : null,
      progressPct,
    },
    cardioWeek: {
      sessions: cardioThisWeek.length,
      minutes: Math.round(cardioThisWeek.reduce((s, c) => s + c.minutes, 0)),
      km: Math.round(cardioThisWeek.reduce((s, c) => s + c.distanceKm, 0) * 10) / 10,
    },
  };
}

export { movingAverage };
