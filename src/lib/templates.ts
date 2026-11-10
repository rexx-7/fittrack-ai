/**
 * Starter workouts. Exercise names are exactly as spelled in the bundled
 * exercise catalogue (data/exerciseCatalogue.json), so each one resolves to
 * its demo video and instructions.
 */

export type TemplatePick = {
  /** Catalogue name, lowercase. */
  name: string;
  /** App muscle group the exercise is filed under in the workout plan. */
  group: string;
  sets: number;
  /** Target reps per set, e.g. "8-12". */
  repRange: string;
};

const pick = (
  name: string,
  group: string,
  repRange: string,
  sets = 3,
): TemplatePick => ({ name, group, sets, repRange });

/** Best exercise first: the heavy compound lifts lead each list. */
const LIBRARY: Record<string, TemplatePick[]> = {
  Chest: [
    pick('barbell bench press', 'Chest', '6-10'),
    pick('dumbbell incline bench press', 'Chest', '8-12'),
    pick('cable standing fly', 'Chest', '10-15'),
    pick('push-up', 'Chest', '10-20'),
  ],
  Triceps: [
    pick('cable pushdown', 'Triceps', '10-15'),
    pick('cable overhead triceps extension (rope attachment)', 'Triceps', '10-15'),
    pick('triceps dip', 'Triceps', '8-12'),
  ],
  Back: [
    pick('cable pulldown', 'Back', '8-12'),
    pick('barbell bent over row', 'Back', '6-10'),
    pick('cable seated row', 'Back', '8-12'),
    pick('dumbbell one arm bent-over row', 'Back', '8-12'),
  ],
  Biceps: [
    pick('ez barbell curl', 'Biceps', '8-12'),
    pick('dumbbell hammer curl', 'Biceps', '10-12'),
    pick('cable curl', 'Biceps', '10-15'),
  ],
  Shoulders: [
    pick('dumbbell seated shoulder press', 'Shoulders', '8-12'),
    pick('dumbbell lateral raise', 'Shoulders', '12-15'),
    pick('dumbbell rear lateral raise', 'Shoulders', '12-15'),
  ],
  Abs: [
    pick('hanging leg raise', 'Abs', '8-15'),
    pick('cable kneeling crunch', 'Abs', '10-15'),
    pick('crunch floor', 'Abs', '15-20'),
  ],
  Legs: [
    pick('barbell squat', 'Legs', '6-10'),
    pick('sled 45° leg press', 'Legs', '8-12'),
    pick('barbell romanian deadlift', 'Legs', '8-10'),
    pick('lever lying leg curl', 'Legs', '10-15'),
    pick('lever leg extension', 'Legs', '10-15'),
    pick('lever seated calf raise', 'Legs', '12-20'),
  ],
};

/** Big muscles first, small ones after. */
const ORDER = ['Legs', 'Back', 'Chest', 'Shoulders', 'Triceps', 'Biceps', 'Abs'];

const SHARE_WHEN_COMBINED: Record<string, number> = {
  Legs: 4,
  Back: 4,
  Chest: 4,
  Shoulders: 3,
  Triceps: 3,
  Biceps: 3,
  Abs: 3,
};

/**
 * A sensible session for the chosen muscle groups: roughly 5-8 exercises,
 * with the number per group depending on how many groups share the day.
 */
export function planWorkout(groups: string[]): TemplatePick[] {
  const chosen = ORDER.filter((g) => groups.includes(g) && LIBRARY[g]);
  if (chosen.length === 0) return [];

  const picks: TemplatePick[] = [];

  chosen.forEach((group) => {
    const library = LIBRARY[group];
    let quota: number;

    if (chosen.length === 1) {
      quota = Math.min(library.length, 6);
    } else {
      quota = SHARE_WHEN_COMBINED[group] ?? 2;
      if (chosen.length >= 3) quota = Math.max(2, quota - 1);
    }

    picks.push(...library.slice(0, Math.min(quota, library.length)));
  });

  return picks;
}

/** Every exercise name used by the starter workouts. */
export function allTemplateNames(): string[] {
  return Object.values(LIBRARY).flatMap((picks) => picks.map((p) => p.name));
}
