import { TemplatePick } from './templates';

/**
 * Ready-made weekly plans. Applying one fills your weekly plan (the muscle
 * groups for each day) and builds each training day's exercises, which you can
 * still edit like any other day. Exercise names match the bundled catalogue.
 */
export type StarterDay = {
  groups: string[];
  picks: TemplatePick[];
};

export type StarterPlan = {
  id: string;
  name: string;
  tagline: string;
  daysPerWeek: number;
  days: Record<string, StarterDay>;
};

const pick = (name: string, group: string, repRange: string, sets = 3): TemplatePick => ({
  name,
  group,
  sets,
  repRange,
});

const PUSH: StarterDay = {
  groups: ['Chest', 'Shoulders', 'Triceps'],
  picks: [
    pick('barbell bench press', 'Chest', '6-10'),
    pick('dumbbell seated shoulder press', 'Shoulders', '8-12'),
    pick('dumbbell incline bench press', 'Chest', '8-12'),
    pick('dumbbell lateral raise', 'Shoulders', '12-15'),
    pick('cable pushdown', 'Triceps', '10-15'),
    pick('cable overhead triceps extension (rope attachment)', 'Triceps', '10-15'),
  ],
};
const PULL: StarterDay = {
  groups: ['Back', 'Biceps'],
  picks: [
    pick('cable pulldown', 'Back', '8-12'),
    pick('barbell bent over row', 'Back', '6-10'),
    pick('cable seated row', 'Back', '8-12'),
    pick('dumbbell rear lateral raise', 'Shoulders', '12-15'),
    pick('ez barbell curl', 'Biceps', '8-12'),
    pick('dumbbell hammer curl', 'Biceps', '10-12'),
  ],
};
const LEGS: StarterDay = {
  groups: ['Legs', 'Abs'],
  picks: [
    pick('barbell squat', 'Legs', '6-10'),
    pick('barbell romanian deadlift', 'Legs', '8-10'),
    pick('sled 45° leg press', 'Legs', '8-12'),
    pick('lever lying leg curl', 'Legs', '10-15'),
    pick('lever seated calf raise', 'Legs', '12-20'),
    pick('hanging leg raise', 'Abs', '8-15'),
  ],
};

const UPPER: StarterDay = {
  groups: ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps'],
  picks: [
    pick('barbell bench press', 'Chest', '6-10'),
    pick('barbell bent over row', 'Back', '6-10'),
    pick('dumbbell seated shoulder press', 'Shoulders', '8-12'),
    pick('cable pulldown', 'Back', '8-12'),
    pick('ez barbell curl', 'Biceps', '8-12'),
    pick('cable pushdown', 'Triceps', '10-15'),
  ],
};
const LOWER: StarterDay = {
  groups: ['Legs', 'Abs'],
  picks: [
    pick('barbell squat', 'Legs', '6-10'),
    pick('barbell romanian deadlift', 'Legs', '8-10'),
    pick('sled 45° leg press', 'Legs', '8-12'),
    pick('lever lying leg curl', 'Legs', '10-15'),
    pick('lever seated calf raise', 'Legs', '12-20'),
    pick('crunch floor', 'Abs', '15-20'),
  ],
};

const FULL_A: StarterDay = {
  groups: ['Legs', 'Chest', 'Back'],
  picks: [
    pick('barbell squat', 'Legs', '6-10'),
    pick('barbell bench press', 'Chest', '6-10'),
    pick('barbell bent over row', 'Back', '6-10'),
    pick('dumbbell lateral raise', 'Shoulders', '12-15', 2),
    pick('ez barbell curl', 'Biceps', '10-12', 2),
  ],
};
const FULL_B: StarterDay = {
  groups: ['Legs', 'Shoulders', 'Back'],
  picks: [
    pick('barbell romanian deadlift', 'Legs', '8-10'),
    pick('dumbbell seated shoulder press', 'Shoulders', '8-12'),
    pick('cable pulldown', 'Back', '8-12'),
    pick('push-up', 'Chest', '10-20', 2),
    pick('cable pushdown', 'Triceps', '10-15', 2),
  ],
};

// 5x5: two alternating workouts, three days a week, one heavy lift at five reps.
const FIVE_A: StarterDay = {
  groups: ['Legs', 'Chest', 'Back'],
  picks: [
    pick('barbell squat', 'Legs', '5', 5),
    pick('barbell bench press', 'Chest', '5', 5),
    pick('barbell bent over row', 'Back', '5', 5),
  ],
};
const FIVE_B: StarterDay = {
  groups: ['Legs', 'Shoulders', 'Back'],
  picks: [
    pick('barbell squat', 'Legs', '5', 5),
    pick('dumbbell seated shoulder press', 'Shoulders', '5', 5),
    pick('barbell romanian deadlift', 'Legs', '5', 1),
  ],
};

const REST: StarterDay = { groups: [], picks: [] };

export const STARTER_PLANS: StarterPlan[] = [
  {
    id: 'ppl',
    name: 'Push / Pull / Legs',
    tagline: 'Six days: push, pull and legs, twice a week.',
    daysPerWeek: 6,
    days: { Monday: PUSH, Tuesday: PULL, Wednesday: LEGS, Thursday: PUSH, Friday: PULL, Saturday: LEGS, Sunday: REST },
  },
  {
    id: 'upper-lower',
    name: 'Upper / Lower',
    tagline: 'Four days: upper body and lower body, twice a week.',
    daysPerWeek: 4,
    days: { Monday: UPPER, Tuesday: LOWER, Wednesday: REST, Thursday: UPPER, Friday: LOWER, Saturday: REST, Sunday: REST },
  },
  {
    id: 'full-body',
    name: 'Full body',
    tagline: 'Three days: the whole body each time, A / B / A.',
    daysPerWeek: 3,
    days: { Monday: FULL_A, Tuesday: REST, Wednesday: FULL_B, Thursday: REST, Friday: FULL_A, Saturday: REST, Sunday: REST },
  },
  {
    id: 'five-by-five',
    name: '5 × 5',
    tagline: 'Three days: a few big lifts for five sets of five.',
    daysPerWeek: 3,
    days: { Monday: FIVE_A, Tuesday: REST, Wednesday: FIVE_B, Thursday: REST, Friday: FIVE_A, Saturday: REST, Sunday: REST },
  },
];
