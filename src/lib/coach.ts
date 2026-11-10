/**
 * Coach insights. These are plain, transparent rules (not a model): each one
 * looks at your own logged data and says something specific and useful.
 * Nothing leaves the device.
 */
import { weeklyRate } from './body';
import { FitnessData } from './data';
import {
  WEEKDAY_NAMES,
  addDays,
  dateKey,
  daysBetween,
  parseDateKey,
  startOfDay,
  startOfWeek,
} from './dates';
import {
  MUSCLE_GROUPS,
  currentStreak,
  describePRDetail,
  doneSets,
  exerciseSessions,
  formatKg,
  incrementFor,
  muscleSetCounts,
  plannedSoFar,
  prTimeline,
  restWeekdaysFromPlan,
  suggestNext,
  titleCase,
  trainedDays,
  weekStats,
} from './fitness';

export type Insight = {
  id: string;
  tone: 'good' | 'tip' | 'warn';
  emoji: string;
  title: string;
  body: string;
  /** Higher shows first. */
  priority: number;
};

const avg = (values: number[]): number =>
  values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;

export function buildInsights(
  data: FitnessData,
  today: Date = new Date(),
): Insight[] {
  const out: Insight[] = [];
  const { profile, plan, workouts } = data;

  const todayStart = startOfDay(today);
  const todayKey = dateKey(todayStart);
  const days = trainedDays(workouts);
  const rest = restWeekdaysFromPlan(plan);
  const streak = currentStreak(days, rest, today);
  const trainedCount = workouts.filter((w) => w.completedSets > 0).length;

  /* ---------------------------------------------------------------- Training */

  if (trainedCount === 0) {
    out.push({
      id: 'first-workout',
      tone: 'tip',
      emoji: '🚀',
      title: 'Log your first workout',
      body: 'Open the Workout tab, tap Auto-build, and tick off your sets. Your insights unlock after the first session.',
      priority: 95,
    });
  } else {
    const lastTrained = workouts
      .filter((w) => w.completedSets > 0)
      .map((w) => w.dateKey)
      .sort()
      .pop() as string;
    const gap = daysBetween(parseDateKey(lastTrained), todayStart);

    if (gap >= 4 && trainedCount >= 3) {
      out.push({
        id: 'welcome-back',
        tone: 'warn',
        emoji: '⏳',
        title: `${gap} days since your last workout`,
        body: 'Pick the shortest session on your plan and just start. The first set is the hardest.',
        priority: 80,
      });
    }
  }

  // Plan adherence this week.
  const weekStart = startOfWeek(today);
  const thisWeek = weekStats(workouts, weekStart);
  const planned = plannedSoFar(plan, today);
  const todayGroups = plan[WEEKDAY_NAMES[today.getDay()]] ?? [];
  const todayPending = todayGroups.length > 0 && !days.has(todayKey);
  const passedPlanned = planned - (todayPending ? 1 : 0);
  const missed = Math.max(0, passedPlanned - thisWeek.sessions);

  if (trainedCount > 0 && passedPlanned >= 2) {
    if (missed >= 2) {
      out.push({
        id: 'behind-plan',
        tone: 'warn',
        emoji: '📉',
        title: `${missed} sessions behind this week`,
        body: `You've done ${thisWeek.sessions} of ${passedPlanned} planned sessions so far. Fit one in today, even a shorter one.`,
        priority: 85,
      });
    } else if (missed === 0 && thisWeek.sessions >= 2) {
      out.push({
        id: 'on-plan',
        tone: 'good',
        emoji: '✅',
        title: 'Right on plan this week',
        body: `${thisWeek.sessions} sessions done so far, exactly as scheduled.`,
        priority: 55,
      });
    }
  }

  if (streak >= 3) {
    out.push({
      id: 'streak',
      tone: 'good',
      emoji: '🔥',
      title: `${streak}-day streak`,
      body: 'Planned rest days don\'t break it. Keep the chain going.',
      priority: streak >= 7 ? 66 : 60,
    });
  }

  // A fresh personal record.
  const prs = prTimeline(workouts);
  const recentPRs = prs.filter(
    (pr) => daysBetween(parseDateKey(pr.dateKey), todayStart) <= 3,
  );
  if (recentPRs.length > 0) {
    const latest = recentPRs[recentPRs.length - 1];
    out.push({
      id: 'recent-pr',
      tone: 'good',
      emoji: '🏆',
      title: `New PR: ${titleCase(latest.exercise)}`,
      body: `${describePRDetail(latest)}. Nice work.`,
      priority: 75,
    });
  }

  // Ready to add weight? Look at the exercises from the last few workouts.
  const recentWorkouts = workouts
    .filter((w) => w.completedSets > 0 && daysBetween(parseDateKey(w.dateKey), todayStart) <= 21)
    .slice(-3);
  const seen = new Set<string>();
  const ready: string[] = [];

  for (let i = recentWorkouts.length - 1; i >= 0; i--) {
    recentWorkouts[i].exercises.forEach((ex) => {
      if (seen.has(ex.key) || doneSets(ex).length === 0) return;
      seen.add(ex.key);

      const sessions = exerciseSessions(workouts, ex.key);
      const last = sessions[sessions.length - 1];
      if (!last || last.workoutId !== recentWorkouts[i].id) return;

      const next = suggestNext(last.sets, {
        lo: 8,
        hi: 12,
        inc: incrementFor(ex.equipment, ex.muscle),
      });

      if (next && next.kind === 'increase' && ready.length < 2) {
        ready.push(`${titleCase(ex.name)}: ${formatKg(next.weight)} kg × ${next.reps}`);
      }
    });
  }

  if (ready.length > 0) {
    out.push({
      id: 'overload-ready',
      tone: 'tip',
      emoji: '⬆️',
      title: 'Ready to add weight',
      body: `You hit the top of the rep range on every set. Next time try ${ready.join(' and ')}.`,
      priority: 70,
    });
  }

  // Volume trend between the last two full weeks.
  const lastFull = weekStats(workouts, addDays(weekStart, -7));
  const before = weekStats(workouts, addDays(weekStart, -14));
  if (before.volume > 0 && before.sessions >= 2) {
    const change = (lastFull.volume - before.volume) / before.volume;
    if (change >= 0.1) {
      out.push({
        id: 'volume-up',
        tone: 'good',
        emoji: '📊',
        title: `Volume up ${Math.round(change * 100)}% last week`,
        body: 'More total work than the week before. That is progressive overload in action.',
        priority: 50,
      });
    } else if (change <= -0.25) {
      out.push({
        id: 'volume-down',
        tone: 'tip',
        emoji: '📊',
        title: `Volume dipped ${Math.round(-change * 100)}% last week`,
        body: 'If that was a planned lighter week, great. If not, check whether sessions were missed or cut short.',
        priority: 58,
      });
    }
  }

  // Muscle groups on the plan but untouched for 10 days.
  const planGroups = new Set<string>();
  Object.values(plan).forEach((groups) => groups.forEach((g) => planGroups.add(g)));
  const tenDaysAgo = dateKey(addDays(todayStart, -9));
  const sets10 = muscleSetCounts(workouts, tenDaysAgo, todayKey);
  const sessions10 = workouts.filter(
    (w) => w.completedSets > 0 && w.dateKey >= tenDaysAgo,
  ).length;

  if (sessions10 >= 3) {
    const neglected = MUSCLE_GROUPS.filter(
      (g) => planGroups.has(g) && (sets10[g] ?? 0) === 0,
    );
    if (neglected.length > 0) {
      out.push({
        id: 'neglected',
        tone: 'warn',
        emoji: '🎯',
        title: `No ${neglected.slice(0, 2).join(' or ')} work in 10 days`,
        body: 'It is on your plan but nothing has been logged. Balanced training builds a balanced physique.',
        priority: 72,
      });
    }
  }

  /* ---------------------------------------------------------------- Nutrition */

  // Last 7 days excluding today (today is still in progress).
  const past7: { key: string; calories: number; protein: number }[] = [];
  for (let i = 1; i <= 7; i++) {
    const key = dateKey(addDays(todayStart, -i));
    const d = data.food[key];
    if (d && d.entries > 0) past7.push({ key, calories: d.calories, protein: d.protein });
  }

  if (past7.length >= 3) {
    const avgCal = Math.round(avg(past7.map((d) => d.calories)));
    const avgPro = Math.round(avg(past7.map((d) => d.protein)));
    const proteinRatio = avgPro / profile.protein;

    if (proteinRatio < 0.85) {
      out.push({
        id: 'protein-low',
        tone: 'tip',
        emoji: '🥚',
        title: 'Protein is running low',
        body: `You're averaging ${avgPro} g a day against a ${Math.round(profile.protein)} g target. Eggs, paneer, curd, chicken or soya chunks make easy top-ups.`,
        priority: 68,
      });
    } else if (proteinRatio >= 0.95) {
      out.push({
        id: 'protein-good',
        tone: 'good',
        emoji: '🥩',
        title: 'Protein on point',
        body: `Averaging ${avgPro} g a day. That is right where it needs to be.`,
        priority: 45,
      });
    }

    const calRatio = avgCal / profile.calories;
    if (profile.goal === 'Muscle Gain' && calRatio < 0.9) {
      out.push({
        id: 'calories-low',
        tone: 'warn',
        emoji: '🍚',
        title: 'Under your calorie target',
        body: `Averaging ${avgCal.toLocaleString('en-IN')} kcal against ${Math.round(profile.calories).toLocaleString('en-IN')}. Building muscle needs a surplus, so add a snack or a bigger portion.`,
        priority: 74,
      });
    } else if (profile.goal === 'Fat Loss' && calRatio > 1.1) {
      out.push({
        id: 'calories-high',
        tone: 'tip',
        emoji: '🍽️',
        title: 'Over your calorie target',
        body: `Averaging ${avgCal.toLocaleString('en-IN')} kcal against ${Math.round(profile.calories).toLocaleString('en-IN')}. Small portion trims add up fast.`,
        priority: 66,
      });
    }
  } else if (trainedCount > 0) {
    out.push({
      id: 'log-food',
      tone: 'tip',
      emoji: '📝',
      title: 'Log meals on more days',
      body: 'Nutrition insights appear once you have logged food on at least 3 of the last 7 days.',
      priority: 30,
    });
  }

  /* -------------------------------------------------------------------- Body */

  if (data.weights.length > 0) {
    const last = data.weights[data.weights.length - 1];
    const since = daysBetween(parseDateKey(last.date), todayStart);

    if (since > 7) {
      out.push({
        id: 'weigh-in',
        tone: 'tip',
        emoji: '⚖️',
        title: 'Time for a weigh-in',
        body: `Your last one was ${since} days ago. Weekly weigh-ins, same time of day, give the cleanest trend.`,
        priority: 40,
      });
    }
  } else {
    out.push({
      id: 'first-weigh-in',
      tone: 'tip',
      emoji: '⚖️',
      title: 'Log your first weigh-in',
      body: 'A few weigh-ins unlock your weekly trend and goal date on the Progress tab.',
      priority: 35,
    });
  }

  const rate = data.weights.length >= 3 ? weeklyRate(data.weights, today) : null;
  if (rate !== null) {
    const perWeek = `${rate >= 0 ? '+' : '-'}${Math.abs(rate).toFixed(2)} kg/week`;

    if (profile.goal === 'Muscle Gain') {
      if (rate < 0.1) {
        out.push({
          id: 'gain-flat',
          tone: 'tip',
          emoji: '📏',
          title: 'Weight is not moving up',
          body: `Your trend is ${perWeek}. To gain steadily, add roughly 200 to 300 kcal a day and check again in two weeks.`,
          priority: 76,
        });
      } else if (rate <= 0.5) {
        out.push({
          id: 'gain-good',
          tone: 'good',
          emoji: '📈',
          title: 'Gaining at a good pace',
          body: `Your trend is ${perWeek}. A slow, steady rise like this is mostly muscle.`,
          priority: 52,
        });
      } else if (rate > 0.75) {
        out.push({
          id: 'gain-fast',
          tone: 'tip',
          emoji: '📈',
          title: 'Gaining quickly',
          body: `Your trend is ${perWeek}. Above about 0.5 kg a week usually adds extra fat; consider trimming 100 to 200 kcal.`,
          priority: 60,
        });
      }
    } else if (profile.goal === 'Fat Loss') {
      if (rate <= -0.25 && rate >= -1) {
        out.push({
          id: 'loss-good',
          tone: 'good',
          emoji: '📉',
          title: 'Losing at a healthy pace',
          body: `Your trend is ${perWeek}. That rate protects muscle while you lean out.`,
          priority: 52,
        });
      } else if (rate > -0.1) {
        out.push({
          id: 'loss-flat',
          tone: 'tip',
          emoji: '📏',
          title: 'Weight is not coming down',
          body: `Your trend is ${perWeek}. Trim roughly 150 to 250 kcal a day or add a little cardio.`,
          priority: 70,
        });
      } else if (rate < -1) {
        out.push({
          id: 'loss-fast',
          tone: 'warn',
          emoji: '⚠️',
          title: 'Dropping fast',
          body: `Your trend is ${perWeek}. Losing more than about 1 kg a week risks muscle; eat a little more.`,
          priority: 78,
        });
      }
    } else if (Math.abs(rate) <= 0.2) {
      out.push({
        id: 'maintain-good',
        tone: 'good',
        emoji: '⚖️',
        title: 'Weight is steady',
        body: `Your trend is ${perWeek}, right on maintenance.`,
        priority: 44,
      });
    }
  }

  /* --------------------------------------------------------------- Hydration */

  const waterDays: { met: boolean }[] = [];
  for (let i = 1; i <= 7; i++) {
    const d = data.water[dateKey(addDays(todayStart, -i))];
    if (d && d.goal > 0) waterDays.push({ met: d.amount >= d.goal });
  }
  const metCount = waterDays.filter((d) => d.met).length;

  if (waterDays.length >= 4) {
    if (metCount >= 5) {
      out.push({
        id: 'water-good',
        tone: 'good',
        emoji: '💧',
        title: 'Hydration habit',
        body: `You hit your water goal on ${metCount} of the last ${waterDays.length} days.`,
        priority: 42,
      });
    } else if (metCount <= 2) {
      out.push({
        id: 'water-low',
        tone: 'tip',
        emoji: '💧',
        title: 'Drink a little more water',
        body: `You hit your goal on only ${metCount} of the last ${waterDays.length} days. Keep a bottle next to you while you train.`,
        priority: 52,
      });
    }
  }

  return out.sort((a, b) => b.priority - a.priority);
}
