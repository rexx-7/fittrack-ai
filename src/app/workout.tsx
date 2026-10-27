import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ImageSourcePropType,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

type WorkoutSet = {
  weight: string;
  reps: string;
  completed: boolean;
};

type Exercise = {
  id: string;
  name: string;
  muscle: string;
  sets: WorkoutSet[];
};

type DayPlan = Record<string, string[]>;

const PLAN_STORAGE_KEY = '@fittrack_ai_weekly_plan_v1';
const SESSION_STORAGE_KEY = '@fittrack_ai_workout_sessions_v1';
const HISTORY_STORAGE_KEY = '@fittrack_ai_workout_history_v1';

/** Per-exercise media registry. Add entries only after the files exist. */
type ExerciseMedia = { anatomy?: ImageSourcePropType; demo?: ImageSourcePropType };
const EXERCISE_MEDIA: Record<string, ExerciseMedia> = {
  'Barbell Bench Press': {
    anatomy: require('../../assets/exercises/barbell-bench-press-muscles.webp'),
    demo: require('../../assets/exercises/barbell-bench-press-demo.gif'),
    // Uncomment after adding assets/exercises/barbell-bench-press.gif:
    // demo: require('../../assets/exercises/barbell-bench-press.gif'),
  },
  // Example for each additional exercise (copy and update the exact name):
  // 'Lat Pulldown': {
  //   anatomy: require('../../assets/exercises/lat-pulldown.webp'),
  //   demo: require('../../assets/exercises/lat-pulldown.gif'),
  // },
};

type WorkoutHistoryEntry = {
  id: string;
  date: string;
  day: string;
  exercises: Exercise[];
  completedSets: number;
  totalSets: number;
  totalVolume: number;
};

const DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

const MUSCLE_GROUPS = [
  'Chest',
  'Triceps',
  'Back',
  'Biceps',
  'Shoulders',
  'Abs',
  'Legs',
];

const DEFAULT_PLAN: DayPlan = {
  Monday: ['Chest', 'Triceps'],
  Tuesday: ['Back', 'Biceps'],
  Wednesday: ['Shoulders', 'Abs'],
  Thursday: ['Chest', 'Triceps'],
  Friday: ['Back', 'Biceps'],
  Saturday: ['Legs', 'Shoulders'],
  Sunday: [],
};

const CORE_EXERCISES: { name: string; muscle: string }[] = [
  // Chest
  { name: 'Barbell Bench Press', muscle: 'Chest' }, { name: 'Paused Barbell Bench Press', muscle: 'Chest' },
  { name: 'Close-Grip Bench Press', muscle: 'Chest' }, { name: 'Wide-Grip Bench Press', muscle: 'Chest' },
  { name: 'Incline Barbell Bench Press', muscle: 'Chest' }, { name: 'Decline Barbell Bench Press', muscle: 'Chest' },
  { name: 'Dumbbell Bench Press', muscle: 'Chest' }, { name: 'Incline Dumbbell Press', muscle: 'Chest' },
  { name: 'Decline Dumbbell Press', muscle: 'Chest' }, { name: 'Neutral-Grip Dumbbell Press', muscle: 'Chest' },
  { name: 'Dumbbell Squeeze Press', muscle: 'Chest' }, { name: 'Dumbbell Floor Press', muscle: 'Chest' },
  { name: 'Machine Chest Press', muscle: 'Chest' }, { name: 'Incline Plate-Loaded Chest Press', muscle: 'Chest' },
  { name: 'Iso-Lateral Chest Press', muscle: 'Chest' }, { name: 'Smith Machine Bench Press', muscle: 'Chest' },
  { name: 'Smith Machine Incline Press', muscle: 'Chest' }, { name: 'Push-Up', muscle: 'Chest' },
  { name: 'Wide Push-Up', muscle: 'Chest' }, { name: 'Close-Grip Push-Up', muscle: 'Chest' },
  { name: 'Decline Push-Up', muscle: 'Chest' }, { name: 'Incline Push-Up', muscle: 'Chest' },
  { name: 'Weighted Push-Up', muscle: 'Chest' }, { name: 'Ring Push-Up', muscle: 'Chest' },
  { name: 'Cable Chest Fly', muscle: 'Chest' }, { name: 'High-to-Low Cable Fly', muscle: 'Chest' },
  { name: 'Low-to-High Cable Fly', muscle: 'Chest' }, { name: 'Single-Arm Cable Fly', muscle: 'Chest' },
  { name: 'Pec Deck Fly', muscle: 'Chest' }, { name: 'Dumbbell Fly', muscle: 'Chest' },
  { name: 'Incline Dumbbell Fly', muscle: 'Chest' }, { name: 'Cable Crossover', muscle: 'Chest' },
  { name: 'Chest Dip', muscle: 'Chest' }, { name: 'Assisted Chest Dip', muscle: 'Chest' },
  // Triceps
  { name: 'Triceps Rope Pushdown', muscle: 'Triceps' }, { name: 'Straight-Bar Triceps Pushdown', muscle: 'Triceps' },
  { name: 'V-Bar Triceps Pushdown', muscle: 'Triceps' }, { name: 'Reverse-Grip Triceps Pushdown', muscle: 'Triceps' },
  { name: 'Single-Arm Cable Pushdown', muscle: 'Triceps' }, { name: 'Overhead Triceps Extension', muscle: 'Triceps' },
  { name: 'Dumbbell Overhead Triceps Extension', muscle: 'Triceps' }, { name: 'Cable Overhead Triceps Extension', muscle: 'Triceps' },
  { name: 'Dumbbell Skull Crusher', muscle: 'Triceps' }, { name: 'EZ-Bar Skull Crusher', muscle: 'Triceps' },
  { name: 'Lying Triceps Extension', muscle: 'Triceps' }, { name: 'Seated Dip Machine', muscle: 'Triceps' },
  { name: 'Bench Dip', muscle: 'Triceps' }, { name: 'Close-Grip Push-Up', muscle: 'Triceps' },
  { name: 'Close-Grip Bench Press', muscle: 'Triceps' }, { name: 'Diamond Push-Up', muscle: 'Triceps' },
  { name: 'Tate Press', muscle: 'Triceps' }, { name: 'JM Press', muscle: 'Triceps' },
  { name: 'Single-Arm Reverse-Grip Pushdown', muscle: 'Triceps' }, { name: 'Cable Kickback', muscle: 'Triceps' },
  // Back
  { name: 'Lat Pulldown', muscle: 'Back' }, { name: 'Wide-Grip Lat Pulldown', muscle: 'Back' },
  { name: 'Close-Grip Lat Pulldown', muscle: 'Back' }, { name: 'Neutral-Grip Lat Pulldown', muscle: 'Back' },
  { name: 'Reverse-Grip Lat Pulldown', muscle: 'Back' }, { name: 'Single-Arm Lat Pulldown', muscle: 'Back' },
  { name: 'Straight-Arm Pulldown', muscle: 'Back' }, { name: 'Assisted Pull-Up', muscle: 'Back' },
  { name: 'Pull-Up', muscle: 'Back' }, { name: 'Chin-Up', muscle: 'Back' }, { name: 'Neutral-Grip Pull-Up', muscle: 'Back' },
  { name: 'Seated Cable Row', muscle: 'Back' }, { name: 'Close-Grip Seated Cable Row', muscle: 'Back' },
  { name: 'Wide-Grip Seated Cable Row', muscle: 'Back' }, { name: 'Single-Arm Cable Row', muscle: 'Back' },
  { name: 'T-Bar Row', muscle: 'Back' }, { name: 'Chest-Supported Row', muscle: 'Back' },
  { name: 'Barbell Bent-Over Row', muscle: 'Back' }, { name: 'Underhand Barbell Row', muscle: 'Back' },
  { name: 'Pendlay Row', muscle: 'Back' }, { name: 'Dumbbell Row', muscle: 'Back' },
  { name: 'Single-Arm Dumbbell Row', muscle: 'Back' }, { name: 'Machine Row', muscle: 'Back' },
  { name: 'Iso-Lateral Row', muscle: 'Back' }, { name: 'Smith Machine Row', muscle: 'Back' },
  { name: 'Inverted Row', muscle: 'Back' }, { name: 'Meadows Row', muscle: 'Back' },
  { name: '45° Back Extension', muscle: 'Back' }, { name: 'Reverse Hyperextension', muscle: 'Back' },
  { name: 'Rack Pull', muscle: 'Back' }, { name: 'Deadlift', muscle: 'Back' },
  // Biceps
  { name: 'Dumbbell Biceps Curl', muscle: 'Biceps' }, { name: 'Alternating Dumbbell Curl', muscle: 'Biceps' },
  { name: 'Hammer Curl', muscle: 'Biceps' }, { name: 'Cross-Body Hammer Curl', muscle: 'Biceps' },
  { name: 'Incline Dumbbell Curl', muscle: 'Biceps' }, { name: 'Concentration Curl', muscle: 'Biceps' },
  { name: 'Preacher Curl', muscle: 'Biceps' }, { name: 'EZ-Bar Preacher Curl', muscle: 'Biceps' },
  { name: 'Barbell Curl', muscle: 'Biceps' }, { name: 'EZ-Bar Curl', muscle: 'Biceps' },
  { name: 'Reverse Curl', muscle: 'Biceps' }, { name: 'Cable Biceps Curl', muscle: 'Biceps' },
  { name: 'Straight-Bar Cable Curl', muscle: 'Biceps' }, { name: 'Rope Cable Curl', muscle: 'Biceps' },
  { name: 'Single-Arm Cable Curl', muscle: 'Biceps' }, { name: 'Bayesian Cable Curl', muscle: 'Biceps' },
  { name: 'Spider Curl', muscle: 'Biceps' }, { name: 'Zottman Curl', muscle: 'Biceps' },
  { name: 'Machine Biceps Curl', muscle: 'Biceps' }, { name: 'Drag Curl', muscle: 'Biceps' },
  // Shoulders
  { name: 'Dumbbell Shoulder Press', muscle: 'Shoulders' }, { name: 'Seated Dumbbell Shoulder Press', muscle: 'Shoulders' },
  { name: 'Standing Dumbbell Shoulder Press', muscle: 'Shoulders' }, { name: 'Arnold Press', muscle: 'Shoulders' },
  { name: 'Barbell Overhead Press', muscle: 'Shoulders' }, { name: 'Seated Barbell Press', muscle: 'Shoulders' },
  { name: 'Behind-the-Neck Press', muscle: 'Shoulders' }, { name: 'Shoulder Press Machine', muscle: 'Shoulders' },
  { name: 'Smith Machine Shoulder Press', muscle: 'Shoulders' }, { name: 'Landmine Press', muscle: 'Shoulders' },
  { name: 'Dumbbell Lateral Raise', muscle: 'Shoulders' }, { name: 'Cable Lateral Raise', muscle: 'Shoulders' },
  { name: 'Single-Arm Cable Lateral Raise', muscle: 'Shoulders' }, { name: 'Lateral Raise Machine', muscle: 'Shoulders' },
  { name: 'Lean-Away Lateral Raise', muscle: 'Shoulders' }, { name: 'Front Raise', muscle: 'Shoulders' },
  { name: 'Dumbbell Front Raise', muscle: 'Shoulders' }, { name: 'Cable Front Raise', muscle: 'Shoulders' },
  { name: 'Plate Front Raise', muscle: 'Shoulders' }, { name: 'Rear Delt Fly', muscle: 'Shoulders' },
  { name: 'Reverse Pec Deck', muscle: 'Shoulders' }, { name: 'Bent-Over Dumbbell Reverse Fly', muscle: 'Shoulders' },
  { name: 'Cable Rear Delt Fly', muscle: 'Shoulders' }, { name: 'Face Pull', muscle: 'Shoulders' },
  { name: 'Upright Row', muscle: 'Shoulders' }, { name: 'Cable Upright Row', muscle: 'Shoulders' },
  { name: 'Dumbbell Shrug', muscle: 'Shoulders' }, { name: 'Barbell Shrug', muscle: 'Shoulders' },
  // Abs
  { name: 'Abdominal Crunch Machine', muscle: 'Abs' }, { name: 'Cable Crunch', muscle: 'Abs' },
  { name: 'Kneeling Cable Crunch', muscle: 'Abs' }, { name: 'Decline Sit-Up', muscle: 'Abs' },
  { name: 'Sit-Up', muscle: 'Abs' }, { name: 'Crunch', muscle: 'Abs' }, { name: 'Reverse Crunch', muscle: 'Abs' },
  { name: 'Bicycle Crunch', muscle: 'Abs' }, { name: 'Russian Twist', muscle: 'Abs' },
  { name: 'Weighted Russian Twist', muscle: 'Abs' }, { name: 'Plank', muscle: 'Abs' },
  { name: 'Side Plank', muscle: 'Abs' }, { name: 'Plank Shoulder Tap', muscle: 'Abs' },
  { name: 'Hanging Knee Raise', muscle: 'Abs' }, { name: 'Hanging Leg Raise', muscle: 'Abs' },
  { name: 'Captain’s Chair Knee Raise', muscle: 'Abs' }, { name: 'Lying Leg Raise', muscle: 'Abs' },
  { name: 'V-Up', muscle: 'Abs' }, { name: 'Dead Bug', muscle: 'Abs' }, { name: 'Bird Dog', muscle: 'Abs' },
  { name: 'Ab Wheel Rollout', muscle: 'Abs' }, { name: 'Stability Ball Crunch', muscle: 'Abs' },
  { name: 'Mountain Climber', muscle: 'Abs' }, { name: 'Hollow Body Hold', muscle: 'Abs' },
  { name: 'Pallof Press', muscle: 'Abs' }, { name: 'Wood Chop', muscle: 'Abs' },
  // Legs
  { name: 'Barbell Squat', muscle: 'Legs' }, { name: 'High-Bar Back Squat', muscle: 'Legs' },
  { name: 'Low-Bar Back Squat', muscle: 'Legs' }, { name: 'Front Squat', muscle: 'Legs' },
  { name: 'Goblet Squat', muscle: 'Legs' }, { name: 'Box Squat', muscle: 'Legs' },
  { name: 'Pause Squat', muscle: 'Legs' }, { name: 'Smith Machine Squat', muscle: 'Legs' },
  { name: 'Hack Squat', muscle: 'Legs' }, { name: 'Pendulum Squat', muscle: 'Legs' },
  { name: 'Leg Press', muscle: 'Legs' }, { name: 'Single-Leg Leg Press', muscle: 'Legs' },
  { name: 'Bulgarian Split Squat', muscle: 'Legs' }, { name: 'Walking Lunge', muscle: 'Legs' },
  { name: 'Reverse Lunge', muscle: 'Legs' }, { name: 'Forward Lunge', muscle: 'Legs' },
  { name: 'Dumbbell Step-Up', muscle: 'Legs' }, { name: 'Split Squat', muscle: 'Legs' },
  { name: 'Romanian Deadlift', muscle: 'Legs' }, { name: 'Dumbbell Romanian Deadlift', muscle: 'Legs' },
  { name: 'Stiff-Leg Deadlift', muscle: 'Legs' }, { name: 'Single-Leg Romanian Deadlift', muscle: 'Legs' },
  { name: 'Leg Curl', muscle: 'Legs' }, { name: 'Seated Leg Curl', muscle: 'Legs' },
  { name: 'Lying Leg Curl', muscle: 'Legs' }, { name: 'Standing Single-Leg Curl', muscle: 'Legs' },
  { name: 'Leg Extension', muscle: 'Legs' }, { name: 'Single-Leg Extension', muscle: 'Legs' },
  { name: 'Hip Thrust', muscle: 'Legs' }, { name: 'Barbell Hip Thrust', muscle: 'Legs' },
  { name: 'Glute Bridge', muscle: 'Legs' }, { name: 'Single-Leg Glute Bridge', muscle: 'Legs' },
  { name: 'Cable Pull-Through', muscle: 'Legs' }, { name: 'Cable Kickback', muscle: 'Legs' },
  { name: 'Hip Abduction Machine', muscle: 'Legs' }, { name: 'Hip Adduction Machine', muscle: 'Legs' },
  { name: 'Standing Calf Raise', muscle: 'Legs' }, { name: 'Seated Calf Raise', muscle: 'Legs' },
  { name: 'Leg Press Calf Raise', muscle: 'Legs' }, { name: 'Donkey Calf Raise', muscle: 'Legs' },
  { name: 'Sled Push', muscle: 'Legs' }, { name: 'Sled Pull', muscle: 'Legs' },
  { name: 'Kettlebell Swing', muscle: 'Legs' }, { name: 'Farmer’s Carry', muscle: 'Legs' },
];

// Additional common variations expand the searchable library while keeping
// the muscle-group planner and existing saved workout data compatible.
const EXERCISE_VARIATIONS: { name: string; muscle: string }[] = [
  ...['Chest'].flatMap((muscle) => ['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Smith Machine'].flatMap((equipment) =>
    ['Flat Press', 'Incline Press', 'Decline Press', 'Single-Arm Press', 'Squeeze Press', 'Pullover'].map((movement) => ({ name: `${equipment} ${movement}`, muscle })) )),
  ...['Triceps'].flatMap((muscle) => ['Rope', 'Straight Bar', 'EZ-Bar', 'Dumbbell', 'Cable', 'Machine'].flatMap((equipment) =>
    ['Overhead Extension', 'Kickback', 'Lying Extension', 'Close-Grip Press', 'Reverse-Grip Pushdown', 'Single-Arm Extension'].map((movement) => ({ name: `${equipment} ${movement}`, muscle })) )),
  ...['Back'].flatMap((muscle) => ['Wide-Grip', 'Close-Grip', 'Neutral-Grip', 'Reverse-Grip', 'Single-Arm', 'Underhand'].flatMap((grip) =>
    ['Pulldown', 'Cable Row', 'Machine Row', 'Dumbbell Row', 'Barbell Row', 'Pullover'].map((movement) => ({ name: `${grip} ${movement}`, muscle })) )),
  ...['Biceps'].flatMap((muscle) => ['Standing', 'Seated', 'Incline', 'Preacher', 'Cable', 'Machine'].flatMap((setup) =>
    ['Dumbbell Curl', 'Hammer Curl', 'Reverse Curl', 'Concentration Curl', 'Alternating Curl', 'Spider Curl'].map((movement) => ({ name: `${setup} ${movement}`, muscle })) )),
  ...['Shoulders'].flatMap((muscle) => ['Dumbbell', 'Cable', 'Machine', 'Barbell', 'Plate', 'Kettlebell'].flatMap((equipment) =>
    ['Lateral Raise', 'Front Raise', 'Rear Delt Fly', 'Shoulder Press', 'Upright Row', 'Shrug'].map((movement) => ({ name: `${equipment} ${movement}`, muscle })) )),
  ...['Abs'].flatMap((muscle) => ['Weighted', 'Decline', 'Cable', 'Machine', 'Stability Ball', 'Bodyweight'].flatMap((setup) =>
    ['Crunch', 'Sit-Up', 'Leg Raise', 'Reverse Crunch', 'Russian Twist', 'Knee Raise'].map((movement) => ({ name: `${setup} ${movement}`, muscle })) )),
  ...['Legs'].flatMap((muscle) => ['Barbell', 'Dumbbell', 'Smith Machine', 'Machine', 'Single-Leg', 'Bodyweight'].flatMap((equipment) =>
    ['Squat', 'Lunge', 'Step-Up', 'Romanian Deadlift', 'Calf Raise', 'Glute Bridge', 'Hip Thrust', 'Good Morning', 'Split Squat', 'Deadlift'].map((movement) => ({ name: `${equipment} ${movement}`, muscle })) )),
];

const EXTRA_EXERCISE_VARIATIONS: { name: string; muscle: string }[] = [
  ...['Chest'].flatMap((muscle) => ['Paused', 'Tempo', 'Alternating', 'Unilateral', 'Resistance-Band', 'Landmine'].flatMap((style) =>
    ['Bench Press', 'Incline Press', 'Floor Press', 'Chest Fly', 'Pullover'].map((movement) => ({ name: `${style} ${movement}`, muscle })) )),
  ...['Triceps'].flatMap((muscle) => ['Seated', 'Standing', 'Lying', 'Cross-Body', 'Unilateral', 'Resistance-Band'].flatMap((style) =>
    ['Overhead Extension', 'Triceps Extension', 'Pushdown', 'Kickback', 'Skull Crusher'].map((movement) => ({ name: `${style} ${movement}`, muscle })) )),
  ...['Back'].flatMap((muscle) => ['Chest-Supported', 'Seal', 'Meadows', 'Pendlay', 'Landmine', 'Resistance-Band'].flatMap((style) =>
    ['Row', 'High Row', 'Low Row', 'Pulldown', 'Pullover'].map((movement) => ({ name: `${style} ${movement}`, muscle })) )),
  ...['Biceps'].flatMap((muscle) => ['Alternating', 'Cross-Body', 'Bayesian', '21s', 'Cheat', 'Resistance-Band'].flatMap((style) =>
    ['Biceps Curl', 'Hammer Curl', 'Reverse Curl', 'Cable Curl', 'Preacher Curl'].map((movement) => ({ name: `${style} ${movement}`, muscle })) )),
  ...['Shoulders'].flatMap((muscle) => ['Seated', 'Standing', 'Lean-Away', 'Partial', 'Alternating', 'Resistance-Band'].flatMap((style) =>
    ['Lateral Raise', 'Front Raise', 'Rear Delt Raise', 'Shoulder Press', 'External Rotation'].map((movement) => ({ name: `${style} ${movement}`, muscle })) )),
  ...['Abs'].flatMap((muscle) => ['Hanging', 'Lying', 'Seated', 'Kneeling', 'Weighted', 'Alternating'].flatMap((style) =>
    ['Knee Raise', 'Leg Raise', 'Crunch', 'Oblique Crunch', 'Toe Touch', 'Flutter Kick'].map((movement) => ({ name: `${style} ${movement}`, muscle })) )),
  ...['Legs'].flatMap((muscle) => ['Paused', 'Tempo', 'Deficit', 'Elevated-Heel', 'Wide-Stance', 'Narrow-Stance', 'Resistance-Band'].flatMap((style) =>
    ['Squat', 'Deadlift', 'Lunge', 'Leg Curl', 'Calf Raise', 'Good Morning', 'Hip Hinge'].map((movement) => ({ name: `${style} ${movement}`, muscle })) )),
];

const EXERCISE_LIBRARY = Array.from(
  new Map([...CORE_EXERCISES, ...EXERCISE_VARIATIONS, ...EXTRA_EXERCISE_VARIATIONS].map((item) => [`${item.muscle}:${item.name.toLowerCase()}`, item])).values()
);

// Main and assisting muscles shown on every exercise card. These are
// practical exercise-library estimates; technique and grip can change emphasis.
function getMuscleTargets(name: string, group: string): { name: string; role: string; icon: string }[] {
  const n = name.toLowerCase();
  const targets: Record<string, { name: string; role: string; icon: string }[]> = {
    Chest: [{ name: 'Chest / pectorals', role: 'Primary', icon: '🫁' }, { name: 'Front deltoids', role: 'Assist', icon: '💪' }, { name: 'Triceps', role: 'Assist', icon: '💪' }],
    Triceps: [{ name: 'Triceps', role: 'Primary', icon: '💪' }, { name: 'Shoulders', role: 'Assist', icon: '🏋️' }],
    Back: [{ name: 'Lats / upper back', role: 'Primary', icon: '🪽' }, { name: 'Biceps', role: 'Assist', icon: '💪' }, { name: 'Rear deltoids', role: 'Assist', icon: '🏋️' }],
    Biceps: [{ name: 'Biceps', role: 'Primary', icon: '💪' }, { name: 'Forearms', role: 'Assist', icon: '✊' }],
    Shoulders: [{ name: 'Deltoids', role: 'Primary', icon: '🏋️' }, { name: 'Traps', role: 'Assist', icon: '💪' }],
    Abs: [{ name: 'Abdominals', role: 'Primary', icon: '🎯' }, { name: 'Obliques / core', role: 'Assist', icon: '🎯' }],
    Legs: [{ name: 'Quadriceps', role: 'Primary', icon: '🦵' }, { name: 'Glutes / hamstrings', role: 'Primary', icon: '🦵' }, { name: 'Calves', role: 'Assist', icon: '🦵' }],
  };
  let result = targets[group] ?? [{ name: group, role: 'Primary', icon: '💪' }];
  if (group === 'Chest' && (n.includes('incline') || n.includes('low-to-high'))) result = [{ name: 'Upper chest', role: 'Primary', icon: '🫁' }, ...targets.Chest.slice(1)];
  if (group === 'Chest' && (n.includes('decline') || n.includes('high-to-low'))) result = [{ name: 'Lower chest', role: 'Primary', icon: '🫁' }, ...targets.Chest.slice(1)];
  if (group === 'Back' && (n.includes('deadlift') || n.includes('back extension') || n.includes('good morning'))) result = [{ name: 'Spinal erectors / lower back', role: 'Primary', icon: '🦴' }, { name: 'Glutes / hamstrings', role: 'Assist', icon: '🦵' }, { name: 'Core', role: 'Assist', icon: '🎯' }];
  if (group === 'Shoulders' && n.includes('lateral')) result = [{ name: 'Side deltoids', role: 'Primary', icon: '🏋️' }, { name: 'Upper traps', role: 'Assist', icon: '💪' }];
  if (group === 'Shoulders' && (n.includes('rear') || n.includes('reverse fly'))) result = [{ name: 'Rear deltoids', role: 'Primary', icon: '🏋️' }, { name: 'Upper back', role: 'Assist', icon: '🪽' }];
  if (group === 'Legs' && n.includes('calf')) result = [{ name: 'Calves', role: 'Primary', icon: '🦵' }];
  if (group === 'Legs' && (n.includes('squat') || n.includes('leg press'))) result = [{ name: 'Quadriceps', role: 'Primary', icon: '🦵' }, { name: 'Glutes', role: 'Primary', icon: '🦵' }, { name: 'Core', role: 'Assist', icon: '🎯' }];
  if (group === 'Abs' && (n.includes('twist') || n.includes('oblique'))) result = [{ name: 'Obliques', role: 'Primary', icon: '🎯' }, { name: 'Abdominals', role: 'Assist', icon: '🎯' }];
  return result;
}

function createExercise(name: string, muscle: string): Exercise {
  return {
    id: `${Date.now()}-${Math.random()}`,
    name,
    muscle,
    sets: Array.from({ length: 3 }, () => ({
      weight: '0',
      reps: '10',
      completed: false,
    })),
  };
}

function getTodayName() {
  const today = new Date().getDay();
  const names = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];
  return names[today];
}

type MuscleMapProps = { group: string; exerciseName: string };

// A real vector anatomy illustration (not emoji). Highlighted areas change by exercise group.
function MuscleMap({ group, exerciseName }: MuscleMapProps) {
  const g = `${group} ${exerciseName}`.toLowerCase();
  const active = '#F05252';
  const secondary = '#F59E0B';
  const base = '#C7D0DC';
  const chest = /chest|bench|push.?up|pec|fly|press/.test(g);
  const back = /back|row|pulldown|pull.?up|chin.?up|deadlift|face pull|lat/.test(g);
  const shoulders = /shoulder|deltoid|overhead|lateral raise|front raise|face pull|press/.test(g);
  const arms = /biceps|curl|triceps|skull|pushdown|dip|extension/.test(g);
  const legs = /leg|squat|lunge|calf|hamstring|quad|glute|deadlift|hinge/.test(g);
  const abs = /abs|core|crunch|plank|twist/.test(g);
  const chestPrimary = /chest|bench|push.?up|pec|fly/.test(g);
  const backPrimary = /back|row|pulldown|pull.?up|chin.?up|deadlift|face pull|lat/.test(g);
  const shoulderPrimary = /shoulder|deltoid|lateral raise|front raise|rear delt|reverse fly/.test(g);
  const armPrimary = /biceps|curl|triceps|skull|pushdown|dip|extension/.test(g);
  const legPrimary = /leg|squat|lunge|calf|hamstring|quad|glute|hinge/.test(g);
  const absPrimary = /abs|core|crunch|plank|twist/.test(g);
  return (
    <View style={styles.anatomyWrap}>
      <View style={styles.anatomyFigure}>
        <Text style={styles.anatomyLabel}>FRONT</Text>
        <Svg width="100%" height={150} viewBox="0 0 100 170">
          <Circle cx="50" cy="15" r="10" fill={base} stroke="#657386" strokeWidth="1.5" />
          <Path d="M40 28 Q50 24 60 28 L66 57 L61 81 L39 81 L34 57 Z" fill={base} stroke="#657386" strokeWidth="1.5" />
          <Path d="M35 32 L23 38 L13 67 L19 70 L32 48" fill={base} stroke="#657386" strokeWidth="1.5" />
          <Path d="M65 32 L77 38 L87 67 L81 70 L68 48" fill={base} stroke="#657386" strokeWidth="1.5" />
          <Path d="M40 80 L38 112 L33 151 L42 151 L50 111 L58 151 L67 151 L62 112 L60 80 Z" fill={base} stroke="#657386" strokeWidth="1.5" />
          <Ellipse cx="42" cy="42" rx="8" ry="8" fill={chestPrimary ? active : (chest || shoulders ? secondary : base)} stroke="#657386" strokeWidth="1" />
          <Ellipse cx="58" cy="42" rx="8" ry="8" fill={chestPrimary ? active : (chest || shoulders ? secondary : base)} stroke="#657386" strokeWidth="1" />
          <Ellipse cx="33" cy="36" rx="7" ry="6" fill={shoulderPrimary ? active : (shoulders || chest ? secondary : base)} stroke="#657386" strokeWidth="1" />
          <Ellipse cx="67" cy="36" rx="7" ry="6" fill={shoulderPrimary ? active : (shoulders || chest ? secondary : base)} stroke="#657386" strokeWidth="1" />
          <Path d="M44 53 L49 53 L49 74 L44 74 Z M51 53 L56 53 L56 74 L51 74 Z" fill={absPrimary ? active : (abs ? active : base)} stroke="#657386" strokeWidth="0.8" />
          <Ellipse cx="25" cy="53" rx="4" ry="12" fill={armPrimary ? active : (arms || chest || back ? secondary : base)} stroke="#657386" strokeWidth="1" />
          <Ellipse cx="75" cy="53" rx="4" ry="12" fill={armPrimary ? active : (arms || chest || back ? secondary : base)} stroke="#657386" strokeWidth="1" />
          <Ellipse cx="40" cy="101" rx="6" ry="18" fill={legPrimary ? active : (legs ? active : base)} stroke="#657386" strokeWidth="1" />
          <Ellipse cx="60" cy="101" rx="6" ry="18" fill={legPrimary ? active : (legs ? active : base)} stroke="#657386" strokeWidth="1" />
        </Svg>
      </View>
      <View style={styles.anatomyFigure}>
        <Text style={styles.anatomyLabel}>BACK</Text>
        <Svg width="100%" height={150} viewBox="0 0 100 170">
          <Circle cx="50" cy="15" r="10" fill={base} stroke="#657386" strokeWidth="1.5" />
          <Path d="M40 28 Q50 24 60 28 L66 57 L61 81 L39 81 L34 57 Z" fill={base} stroke="#657386" strokeWidth="1.5" />
          <Path d="M35 32 L23 38 L13 67 L19 70 L32 48 M65 32 L77 38 L87 67 L81 70 L68 48" fill={base} stroke="#657386" strokeWidth="1.5" />
          <Path d="M40 80 L38 112 L33 151 L42 151 L50 111 L58 151 L67 151 L62 112 L60 80 Z" fill={base} stroke="#657386" strokeWidth="1.5" />
          <Path d="M39 33 L50 43 L61 33 L59 56 L50 65 L41 56 Z" fill={backPrimary ? active : (back || shoulders ? secondary : base)} stroke="#657386" strokeWidth="1" />
          <Ellipse cx="36" cy="47" rx="6" ry="13" fill={backPrimary ? active : (back ? secondary : base)} stroke="#657386" strokeWidth="1" />
          <Ellipse cx="64" cy="47" rx="6" ry="13" fill={backPrimary ? active : (back ? secondary : base)} stroke="#657386" strokeWidth="1" />
          <Ellipse cx="25" cy="53" rx="4" ry="12" fill={armPrimary ? active : (arms || chest || back ? secondary : base)} stroke="#657386" strokeWidth="1" />
          <Ellipse cx="75" cy="53" rx="4" ry="12" fill={armPrimary ? active : (arms || chest || back ? secondary : base)} stroke="#657386" strokeWidth="1" />
          <Ellipse cx="40" cy="88" rx="7" ry="10" fill={legPrimary ? active : (legs ? active : base)} stroke="#657386" strokeWidth="1" />
          <Ellipse cx="60" cy="88" rx="7" ry="10" fill={legPrimary ? active : (legs ? active : base)} stroke="#657386" strokeWidth="1" />
          <Ellipse cx="40" cy="116" rx="5" ry="18" fill={legPrimary ? active : (legs ? active : base)} stroke="#657386" strokeWidth="1" />
          <Ellipse cx="60" cy="116" rx="5" ry="18" fill={legPrimary ? active : (legs ? active : base)} stroke="#657386" strokeWidth="1" />
          {abs && <Ellipse cx="50" cy="61" rx="5" ry="13" fill={active} />}
        </Svg>
      </View>
      <View style={styles.anatomyLegend}>
        <View style={styles.legendDotPrimary} /><Text style={styles.legendText}>Primary</Text>
        <View style={styles.legendDotSecondary} /><Text style={styles.legendText}>Secondary</Text>
        <View style={styles.legendDotBase} /><Text style={styles.legendText}>Untargeted</Text>
      </View>
    </View>
  );
}

export default function WorkoutScreen() {
  const router = useRouter();
  const [plan, setPlan] = useState<DayPlan>(DEFAULT_PLAN);
  const [selectedDay, setSelectedDay] = useState<string>(getTodayName());
  const [sessions, setSessions] = useState<Record<string, Exercise[]>>({});
  const [showExerciseList, setShowExerciseList] = useState(false);
  const [exerciseSearch, setExerciseSearch] = useState('');
  const [editingPlan, setEditingPlan] = useState(false);
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [saveStatus, setSaveStatus] = useState('Loading plan...');

  const exercises = sessions[selectedDay] ?? [];
  const selectedMuscles = plan[selectedDay] ?? [];

  // Restore saved workout sessions when the screen opens.
  useEffect(() => {
    let mounted = true;

    async function loadSessions() {
      try {
        const saved = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as Record<string, Exercise[]>;
          if (mounted && parsed && typeof parsed === 'object') {
            setSessions(parsed);
          }
        }
      } catch (error) {
        console.error('Could not load workout sessions:', error);
      }
    }

    loadSessions();
    return () => {
      mounted = false;
    };
  }, []);

  // Automatically save active sessions whenever they change.
  useEffect(() => {
    AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessions)).catch(
      (error) => console.error('Could not save workout sessions:', error)
    );
  }, [sessions]);

  useEffect(() => {
    let mounted = true;

    async function loadPlan() {
      try {
        const saved = await AsyncStorage.getItem(PLAN_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as DayPlan;
          const merged: DayPlan = { ...DEFAULT_PLAN };
          for (const day of DAYS) {
            if (Array.isArray(parsed[day])) {
              merged[day] = parsed[day].filter((muscle) =>
                MUSCLE_GROUPS.includes(muscle)
              );
            }
          }
          if (mounted) setPlan(merged);
        }
      } catch {
        if (mounted) {
          setSaveStatus('Could not load saved plan');
        }
      } finally {
        if (mounted) {
          setLoadingPlan(false);
          setSaveStatus('Plan loaded');
        }
      }
    }

    loadPlan();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (loadingPlan) return;

    let cancelled = false;
    setSaveStatus('Saving...');
    const timer = setTimeout(async () => {
      try {
        await AsyncStorage.setItem(PLAN_STORAGE_KEY, JSON.stringify(plan));
        if (!cancelled) setSaveStatus('Plan saved on this device');
      } catch {
        if (!cancelled) setSaveStatus('Could not save plan');
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [plan, loadingPlan]);

  const completedSets = exercises.reduce(
    (total, exercise) =>
      total + exercise.sets.filter((set) => set.completed).length,
    0
  );

  const totalSets = exercises.reduce(
    (total, exercise) => total + exercise.sets.length,
    0
  );

  const totalVolume = exercises.reduce(
    (total, exercise) =>
      total +
      exercise.sets.reduce(
        (setTotal, set) =>
          setTotal +
          (set.completed
            ? Math.max(0, Number(set.weight) || 0) *
              Math.max(0, Number(set.reps) || 0)
            : 0),
        0
      ),
    0
  );

  const availableExercises = useMemo(
    () =>
      EXERCISE_LIBRARY.filter((item) =>
        selectedMuscles.includes(item.muscle) &&
        item.name.toLowerCase().includes(exerciseSearch.trim().toLowerCase())
      ),
    [selectedMuscles, exerciseSearch]
  );

  function updateCurrentSession(updater: (current: Exercise[]) => Exercise[]) {
    setSessions((current) => ({
      ...current,
      [selectedDay]: updater(current[selectedDay] ?? []),
    }));
  }

  function toggleMuscle(muscle: string) {
    setPlan((current) => {
      const currentGroups = current[selectedDay] ?? [];
      const nextGroups = currentGroups.includes(muscle)
        ? currentGroups.filter((item) => item !== muscle)
        : [...currentGroups, muscle];

      return { ...current, [selectedDay]: nextGroups };
    });
  }

  function addExercise(name: string, muscle: string) {
    updateCurrentSession((current) => [
      ...current,
      createExercise(name, muscle),
    ]);
    setShowExerciseList(false);
  }

  function updateSet(
    exerciseId: string,
    setIndex: number,
    field: 'weight' | 'reps',
    value: string
  ) {
    if (value !== '' && !/^\d*\.?\d*$/.test(value)) return;

    updateCurrentSession((current) =>
      current.map((exercise) =>
        exercise.id === exerciseId
          ? {
              ...exercise,
              sets: exercise.sets.map((set, index) =>
                index === setIndex ? { ...set, [field]: value } : set
              ),
            }
          : exercise
      )
    );
  }

  function toggleSet(exerciseId: string, setIndex: number) {
    updateCurrentSession((current) =>
      current.map((exercise) =>
        exercise.id === exerciseId
          ? {
              ...exercise,
              sets: exercise.sets.map((set, index) =>
                index === setIndex
                  ? { ...set, completed: !set.completed }
                  : set
              ),
            }
          : exercise
      )
    );
  }

  function addSet(exerciseId: string) {
    updateCurrentSession((current) =>
      current.map((exercise) => {
        if (exercise.id !== exerciseId) return exercise;
        const previousSet = exercise.sets[exercise.sets.length - 1];

        return {
          ...exercise,
          sets: [
            ...exercise.sets,
            {
              weight: previousSet?.weight ?? '0',
              reps: previousSet?.reps ?? '10',
              completed: false,
            },
          ],
        };
      })
    );
  }

  function removeExercise(exerciseId: string) {
    updateCurrentSession((current) =>
      current.filter((exercise) => exercise.id !== exerciseId)
    );
  }

  async function finishWorkout() {
    if (exercises.length === 0) {
      const message = 'Add an exercise before finishing your workout.';
      if (Platform.OS === 'web') {
        window.alert(message);
      } else {
        Alert.alert('No exercises', message);
      }
      return;
    }

    try {
      const savedHistory = await AsyncStorage.getItem(HISTORY_STORAGE_KEY);
      let history: WorkoutHistoryEntry[] = [];

      if (savedHistory) {
        const parsed: unknown = JSON.parse(savedHistory);
        if (!Array.isArray(parsed)) {
          throw new Error('Saved workout history has an invalid format.');
        }
        history = parsed as WorkoutHistoryEntry[];
      }

      const completedWorkout: WorkoutHistoryEntry = {
        id: `${Date.now()}`,
        date: new Date().toISOString(),
        day: selectedDay,
        exercises: JSON.parse(JSON.stringify(exercises)) as Exercise[],
        completedSets,
        totalSets,
        totalVolume: Math.round(totalVolume),
      };

      await AsyncStorage.setItem(
        HISTORY_STORAGE_KEY,
        JSON.stringify([completedWorkout, ...history])
      );

      const successMessage =
        `Exercises: ${exercises.length}\n` +
        `Completed sets: ${completedSets}/${totalSets}\n` +
        `Training volume: ${Math.round(totalVolume).toLocaleString()} kg\n\n` +
        'Workout saved to your history on this device.';

      if (Platform.OS === 'web') {
        window.alert(`${selectedDay} workout completed!\n\n${successMessage}`);
        // Keep the exercises in the weekly plan, but reset completed
        // checkboxes so the workout is ready for the next session.
        updateCurrentSession((current) =>
          current.map((exercise) => ({
            ...exercise,
            sets: exercise.sets.map((set) => ({
              ...set,
              completed: false,
            })),
          }))
        );
        setShowExerciseList(false);
      } else {
        Alert.alert(`${selectedDay} workout completed!`, successMessage, [
          {
            text: 'OK',
            onPress: () => {
              // Keep the exercises in the weekly plan, but reset completed
              // checkboxes so the workout is ready for the next session.
              updateCurrentSession((current) =>
                current.map((exercise) => ({
                  ...exercise,
                  sets: exercise.sets.map((set) => ({
                    ...set,
                    completed: false,
                  })),
                }))
              );
              setShowExerciseList(false);
            },
          },
        ]);
      }
    } catch (error) {
      console.error('Failed to save workout:', error);
      const message =
        'Could not save workout. Your workout has not been cleared. Please try again.';
      if (Platform.OS === 'web') {
        window.alert(message);
      } else {
        Alert.alert('Could not save workout', message);
      }
    }
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.eyebrow}>FITTRACK AI</Text>
      <Text style={styles.heading}>Workout</Text>
      <Text style={styles.subtitle}>Your weekly split, your rules.</Text>
      <TouchableOpacity
        style={styles.historyButton}
        onPress={() => router.push('/workout-history')}
      >
        <Text style={styles.historyButtonText}>
          📋 View Workout History
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.progressButton}
        onPress={() => router.push('/exercise-progress')}
      >
        <Text style={styles.progressButtonText}>
          📈 Exercise Progress
        </Text>
      </TouchableOpacity>

      <View style={styles.daySelector}>
        {DAYS.map((day) => {
          const active = selectedDay === day;
          return (
            <TouchableOpacity
              key={day}
              onPress={() => {
                setSelectedDay(day);
                setShowExerciseList(false);
              }}
              style={[styles.dayButton, active && styles.dayButtonActive]}
            >
              <Text style={[styles.dayShort, active && styles.dayTextActive]}>
                {day.slice(0, 3)}
              </Text>
              <Text style={[styles.dayDate, active && styles.dayTextActive]}>
                {day === getTodayName() ? 'TODAY' : (plan[day] ?? []).length === 0 ? 'REST' : `${(plan[day] ?? []).length} groups`}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={styles.planCard}>
        <View style={styles.planHeader}>
          <View style={styles.planHeadingContainer}>
            <Text style={styles.cardTitle}>{selectedDay}'s Plan</Text>
            <Text style={styles.description}>
              {selectedMuscles.length > 0
                ? selectedMuscles.join(' + ')
                : 'Rest day — recovery is part of progress.'}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => {
              setEditingPlan((current) => !current);
              setShowExerciseList(false);
            }}
            style={styles.editButton}
          >
            <Text style={styles.editButtonText}>
              {editingPlan ? 'Done' : 'Edit plan'}
            </Text>
          </TouchableOpacity>
        </View>

        {editingPlan && (
          <View style={styles.editor}>
            <Text style={styles.editorLabel}>
              Choose muscle groups for {selectedDay}
            </Text>
            <Text style={styles.editorHint}>
              Select one or more. Select none to make this a rest day.
            </Text>
            <View style={styles.chipContainer}>
              {MUSCLE_GROUPS.map((muscle) => {
                const active = selectedMuscles.includes(muscle);
                return (
                  <TouchableOpacity
                    key={muscle}
                    onPress={() => toggleMuscle(muscle)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        active && styles.chipTextActive,
                      ]}
                    >
                      {active ? '✓ ' : '+ '}
                      {muscle}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.saveStatus}>
              {loadingPlan ? 'Loading saved plan...' : saveStatus}
            </Text>
          </View>
        )}

        {!editingPlan && (
          <View style={styles.musclePills}>
            {selectedMuscles.map((muscle) => (
              <View key={muscle} style={styles.musclePill}>
                <Text style={styles.musclePillText}>{muscle}</Text>
              </View>
            ))}
          </View>
        )}
      </View>

      <View style={styles.summaryCard}>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryNumber}>{exercises.length}</Text>
          <Text style={styles.summaryLabel}>Exercises</Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.summaryItem}>
          <Text style={styles.summaryNumber}>
            {completedSets}/{totalSets}
          </Text>
          <Text style={styles.summaryLabel}>Sets done</Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.summaryItem}>
          <Text style={styles.summaryNumber}>
            {Math.round(totalVolume).toLocaleString()}
          </Text>
          <Text style={styles.summaryLabel}>Volume (kg)</Text>
        </View>
      </View>

      {loadingPlan && (
        <View style={styles.loadingCard}>
          <ActivityIndicator color="#A3E635" />
          <Text style={styles.loadingText}>Loading your saved plan...</Text>
        </View>
      )}

      {!loadingPlan && selectedMuscles.length === 0 && (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyIcon}>🌿</Text>
          <Text style={styles.cardTitle}>Rest and recover</Text>
          <Text style={styles.description}>
            This day has no muscle groups assigned. Tap Edit plan if you'd like
            to schedule a workout here.
          </Text>
        </View>
      )}

      {exercises.map((exercise, exerciseIndex) => (
        <View key={exercise.id} style={styles.exerciseCard}>
          <View style={styles.exerciseHeader}>
            <View style={styles.exerciseTitleContainer}>
              <Text style={styles.exerciseNumber}>
                {exercise.muscle.toUpperCase()} · EXERCISE{' '}
                {String(exerciseIndex + 1).padStart(2, '0')}
              </Text>
              <Text style={styles.exerciseTitle}>{exercise.name}</Text>
            </View>
            <TouchableOpacity
              accessibilityLabel={`Remove ${exercise.name}`}
              onPress={() => removeExercise(exercise.id)}
              style={styles.removeButton}
            >
              <Text style={styles.removeText}>Remove</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.exerciseMediaRow}>
            <View style={styles.exerciseMediaCard}>
              <Text style={styles.exerciseMediaTitle}>MUSCLE ANATOMY</Text>
              {EXERCISE_MEDIA[exercise.name]?.anatomy ? (
                <Image source={EXERCISE_MEDIA[exercise.name].anatomy!} style={styles.exerciseAnatomyImage} resizeMode="contain" accessibilityLabel={`${exercise.name} muscle anatomy`} />
              ) : (
                <View style={styles.mediaFallback}>
                  <Text style={styles.mediaFallbackTitle}>Anatomy image needed</Text>
                  <Text style={styles.mediaFallbackText}>Add a matching .webp file and registry entry.</Text>
                </View>
              )}
            </View>
            <View style={styles.exerciseMediaCard}>
              <Text style={styles.exerciseMediaTitle}>EXERCISE DEMONSTRATION</Text>
              {EXERCISE_MEDIA[exercise.name]?.demo ? (
                <Image source={EXERCISE_MEDIA[exercise.name].demo!} style={styles.exerciseDemoGif} resizeMode="contain" accessibilityLabel={`${exercise.name} demonstration GIF`} />
              ) : (
                <View style={styles.mediaFallback}>
                  <Text style={styles.mediaFallbackTitle}>Demo GIF needed</Text>
                  <Text style={styles.mediaFallbackText}>Add a matching .gif file and registry entry.</Text>
                </View>
              )}
            </View>
          </View>

          <View style={styles.muscleTargetPanel}>
            <Text style={styles.musclePanelTitle}>MUSCLES WORKED</Text>
            <Text style={styles.musclePanelSubtitle}>Main muscles and assisting muscles</Text>
            <View style={styles.muscleTargetGrid}>
              {getMuscleTargets(exercise.name, exercise.muscle).map((target) => (
                <View key={`${exercise.id}-${target.name}`} style={styles.muscleTargetItem}>
                  <View style={[styles.muscleIconBox, target.role === 'Primary' && styles.muscleIconBoxPrimary]}>
                    <View style={styles.muscleMiniDiagram}><View style={styles.muscleMiniBody} /><View style={styles.muscleMiniHighlight} /></View>
                  </View>
                  <View style={styles.muscleTargetText}>
                    <Text style={styles.muscleTargetName}>{target.name}</Text>
                    <Text style={[styles.muscleTargetRole, target.role === 'Primary' && styles.primaryRole]}>{target.role.toUpperCase()}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.tableHeader}>
            <Text style={[styles.tableHeading, styles.setColumn]}>SET</Text>
            <Text style={[styles.tableHeading, styles.inputColumn]}>KG</Text>
            <Text style={[styles.tableHeading, styles.inputColumn]}>REPS</Text>
            <Text style={[styles.tableHeading, styles.doneColumn]}>DONE</Text>
          </View>

          {exercise.sets.map((set, setIndex) => (
            <View
              key={`${exercise.id}-set-${setIndex}`}
              style={[styles.setRow, set.completed && styles.completedSetRow]}
            >
              <Text style={styles.setNumber}>{setIndex + 1}</Text>
              <TextInput
                style={styles.numberInput}
                value={set.weight}
                onChangeText={(value) =>
                  updateSet(exercise.id, setIndex, 'weight', value)
                }
                keyboardType="decimal-pad"
                selectTextOnFocus
                accessibilityLabel={`Set ${setIndex + 1} weight in kg`}
              />
              <TextInput
                style={styles.numberInput}
                value={set.reps}
                onChangeText={(value) =>
                  updateSet(exercise.id, setIndex, 'reps', value)
                }
                keyboardType="number-pad"
                selectTextOnFocus
                accessibilityLabel={`Set ${setIndex + 1} repetitions`}
              />
              <TouchableOpacity
                onPress={() => toggleSet(exercise.id, setIndex)}
                style={[
                  styles.checkButton,
                  set.completed && styles.checkButtonCompleted,
                ]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: set.completed }}
                accessibilityLabel={`Mark set ${setIndex + 1} ${
                  set.completed ? 'incomplete' : 'complete'
                }`}
              >
                <Text
                  style={[
                    styles.checkText,
                    set.completed && styles.checkTextCompleted,
                  ]}
                >
                  {set.completed ? '✓' : '○'}
                </Text>
              </TouchableOpacity>
            </View>
          ))}

          <TouchableOpacity
            style={styles.addSetButton}
            onPress={() => addSet(exercise.id)}
          >
            <Text style={styles.addSetText}>+ Add Set</Text>
          </TouchableOpacity>
        </View>
      ))}

      {!loadingPlan && selectedMuscles.length > 0 && !showExerciseList && (
        <TouchableOpacity
          style={styles.addExerciseButton}
          onPress={() => { setExerciseSearch(''); setShowExerciseList(true); }}
        >
          <Text style={styles.addExerciseText}>+ Add Exercise</Text>
        </TouchableOpacity>
      )}

      {showExerciseList && (
        <View style={styles.exerciseCard}>
          <Text style={styles.cardTitle}>Choose an Exercise</Text>
          <Text style={styles.description}>
            Search {EXERCISE_LIBRARY.length}+ exercises matching {selectedDay}'s assigned muscle groups.
          </Text>
          <TextInput
            style={styles.exerciseSearchInput}
            value={exerciseSearch}
            onChangeText={setExerciseSearch}
            placeholder="Search exercise (e.g. incline press, cable row)"
            placeholderTextColor="#858B99"
            autoCapitalize="none"
            clearButtonMode="while-editing"
          />
          <Text style={styles.exerciseCount}>{availableExercises.length} matching exercises</Text>

          {availableExercises.length === 0 ? (
            <Text style={styles.description}>
              No exercises are available for this plan.
            </Text>
          ) : (
            availableExercises.map((item) => (
              <TouchableOpacity
                key={item.name}
                style={styles.exerciseOption}
                onPress={() => addExercise(item.name, item.muscle)}
              >
                <View style={styles.optionTextContainer}>
                  <Text style={styles.exerciseOptionText}>{item.name}</Text>
                  <Text style={styles.optionMuscle}>{item.muscle}</Text>
                </View>
                <Text style={styles.optionPlus}>+</Text>
              </TouchableOpacity>
            ))
          )}

          <TouchableOpacity
            style={styles.cancelButton}
            onPress={() => { setShowExerciseList(false); setExerciseSearch(''); }}
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      )}

      {exercises.length > 0 && (
        <TouchableOpacity style={styles.finishButton} onPress={finishWorkout}>
          <Text style={styles.finishButtonText}>Finish Workout</Text>
        </TouchableOpacity>
      )}

      <Text style={styles.footer}>
        Your weekly exercise plan stays saved on this device. Finished workouts
        are saved to your workout history.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#0B0D12',
  },
  container: {
    padding: 20,
    paddingTop: 55,
    paddingBottom: 120,
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
  },
  eyebrow: {
    color: '#A3E635',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 8,
  },
  heading: {
    color: '#FFFFFF',
    fontSize: 30,
    fontWeight: '800',
  },
  subtitle: {
    color: '#858B99',
    fontSize: 14,
    marginTop: 8,
    marginBottom: 20,
  },
  historyButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#171A22',
    borderWidth: 1,
    borderColor: '#536D28',
    borderRadius: 11,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 16,
  },
  historyButtonText: {
    color: '#A3E635',
    fontSize: 13,
    fontWeight: '800',
  },
    progressButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#171A22',
    borderWidth: 1,
    borderColor: '#536D28',
    borderRadius: 11,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 16,
    marginTop: -8,
  },
  progressButtonText: {
    color: '#A3E635',
    fontSize: 13,
    fontWeight: '800',
  },
  daySelector: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 18,
  },
  dayButton: {
    flexGrow: 1,
    minWidth: 72,
    backgroundColor: '#171A22',
    borderWidth: 1,
    borderColor: '#282C36',
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  dayButtonActive: {
    backgroundColor: '#A3E635',
    borderColor: '#A3E635',
  },
  dayShort: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  dayDate: {
    color: '#858B99',
    fontSize: 8,
    fontWeight: '700',
    marginTop: 5,
  },
  dayTextActive: {
    color: '#10130B',
  },
  planCard: {
    backgroundColor: '#171A22',
    borderWidth: 1,
    borderColor: '#282C36',
    borderRadius: 18,
    padding: 18,
    marginBottom: 18,
  },
  planHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  planHeadingContainer: {
    flex: 1,
  },
  cardTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  description: {
    color: '#858B99',
    fontSize: 13,
    lineHeight: 21,
    marginTop: 9,
    marginBottom: 5,
  },
  editButton: {
    paddingVertical: 9,
    paddingHorizontal: 12,
    backgroundColor: '#292F20',
    borderRadius: 9,
  },
  editButtonText: {
    color: '#A3E635',
    fontSize: 12,
    fontWeight: '800',
  },
  editor: {
    borderTopWidth: 1,
    borderTopColor: '#282C36',
    marginTop: 16,
    paddingTop: 15,
  },
  editorLabel: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  editorHint: {
    color: '#858B99',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
    marginBottom: 12,
  },
  chipContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderColor: '#3A404D',
    backgroundColor: '#10131A',
    borderRadius: 20,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  chipActive: {
    borderColor: '#A3E635',
    backgroundColor: '#27351A',
  },
  chipText: {
    color: '#C3C7D1',
    fontSize: 12,
    fontWeight: '700',
  },
  chipTextActive: {
    color: '#C8F58C',
  },
  saveStatus: {
    color: '#858B99',
    fontSize: 11,
    marginTop: 13,
  },
  musclePills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 12,
  },
  musclePill: {
    backgroundColor: '#252B1D',
    borderRadius: 20,
    paddingVertical: 7,
    paddingHorizontal: 11,
  },
  musclePillText: {
    color: '#C8F58C',
    fontSize: 11,
    fontWeight: '700',
  },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: '#171A22',
    borderWidth: 1,
    borderColor: '#282C36',
    borderRadius: 18,
    paddingVertical: 20,
    marginBottom: 22,
  },
  summaryItem: {
    alignItems: 'center',
    flex: 1,
  },
  summaryNumber: {
    color: '#A3E635',
    fontSize: 21,
    fontWeight: '800',
  },
  summaryLabel: {
    color: '#858B99',
    fontSize: 11,
    marginTop: 6,
  },
  divider: {
    width: 1,
    height: 35,
    backgroundColor: '#343945',
  },
  loadingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#171A22',
    borderRadius: 14,
    padding: 18,
    marginBottom: 18,
  },
  loadingText: {
    color: '#858B99',
    fontSize: 13,
  },
  emptyCard: {
    alignItems: 'center',
    backgroundColor: '#171A22',
    borderWidth: 1,
    borderColor: '#282C36',
    borderRadius: 18,
    padding: 24,
    marginBottom: 20,
  },
  emptyIcon: {
    fontSize: 38,
    marginBottom: 12,
  },
  exerciseCard: {
    backgroundColor: '#171A22',
    borderWidth: 1,
    borderColor: '#282C36',
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
  },
  gifCaption: {
    color: '#858B99', fontSize: 9, fontWeight: '800', letterSpacing: 1.1,
    textAlign: 'center', paddingBottom: 10,
  },
  anatomyWrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', backgroundColor: '#0B0D12', borderRadius: 12, padding: 8, marginBottom: 12, borderWidth: 1, borderColor: '#252B36' },
  anatomyFigure: { flex: 1, alignItems: 'center' },
  anatomyLabel: { color: '#8D98A9', fontSize: 9, fontWeight: '900', letterSpacing: 1.4 },
  anatomyLegend: { position: 'absolute', bottom: 5, right: 8, flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDotPrimary: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#F05252' },
  legendDotSecondary: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#F59E0B', marginLeft: 8, marginRight: 4 },
  legendDotBase: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#C7D0DC', marginLeft: 5 },
  legendText: { color: '#8D98A9', fontSize: 8 },
  muscleMiniDiagram: { width: 30, height: 34, alignItems: 'center', justifyContent: 'center' },
  muscleMiniBody: { width: 14, height: 28, borderRadius: 7, backgroundColor: '#AAB6C5', borderWidth: 1, borderColor: '#637184' },
  muscleMiniHighlight: { position: 'absolute', top: 8, width: 17, height: 7, borderRadius: 5, backgroundColor: '#F05252' },
  muscleTargetPanel: {
    backgroundColor: '#10131A', borderRadius: 13, padding: 12, marginBottom: 16,
    borderWidth: 1, borderColor: '#292E39',
  },
  musclePanelTitle: { color: '#FFFFFF', fontSize: 11, fontWeight: '900', letterSpacing: 1.2 },
  musclePanelSubtitle: { color: '#858B99', fontSize: 11, marginTop: 4, marginBottom: 10 },
  muscleTargetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  muscleTargetItem: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#191D26',
    borderRadius: 10, padding: 8, minWidth: '47%', flexGrow: 1, flexBasis: '47%',
    borderWidth: 1, borderColor: '#292E39',
  },
  muscleIconBox: {
    width: 38, height: 38, borderRadius: 9, backgroundColor: '#242A35',
    alignItems: 'center', justifyContent: 'center',
  },
  muscleIconBoxPrimary: { backgroundColor: '#29381B', borderWidth: 1, borderColor: '#536D28' },
  muscleIcon: { fontSize: 21 },
  muscleTargetText: { flex: 1 },
  muscleTargetName: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  muscleTargetRole: { color: '#858B99', fontSize: 9, fontWeight: '800', marginTop: 3, letterSpacing: 0.7 },
  primaryRole: { color: '#A3E635' },
  exerciseHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 20,
    gap: 10,
  },
  exerciseTitleContainer: {
    flex: 1,
  },
  exerciseNumber: {
    color: '#A3E635',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  exerciseTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  removeButton: {
    paddingVertical: 7,
    paddingHorizontal: 10,
    backgroundColor: '#29202A',
    borderRadius: 8,
  },
  removeText: {
    color: '#FCA5A5',
    fontSize: 11,
    fontWeight: '700',
  },
  exerciseMediaRow: { flexDirection: 'row', gap: 10, marginTop: 12, marginBottom: 12 },
  exerciseMediaCard: { flex: 1, minWidth: 0, backgroundColor: '#10131A', borderWidth: 1, borderColor: '#252B36', borderRadius: 12, padding: 8 },
  exerciseMediaTitle: { color: '#A3E635', fontSize: 9, fontWeight: '900', letterSpacing: 1, marginBottom: 7 },
  exerciseAnatomyImage: { width: '100%', height: 190 },
  exerciseDemoGif: { width: '100%', height: 190 },
  mediaFallback: { height: 190, alignItems: 'center', justifyContent: 'center', padding: 10, borderRadius: 8, backgroundColor: '#0B0D12', borderWidth: 1, borderColor: '#252B36' },
  mediaFallbackTitle: { color: '#C7D0DC', fontSize: 12, fontWeight: '800', textAlign: 'center', marginBottom: 5 },
  mediaFallbackText: { color: '#8D98A9', fontSize: 10, textAlign: 'center', lineHeight: 15 },
  exerciseGifContainer: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#151922',
    borderRadius: 12,
    overflow: 'hidden',
    marginTop: 12,
    marginBottom: 14,
  },
  exerciseGif: {
    width: '100%',
    height: '100%',
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  tableHeading: {
    color: '#858B99',
    fontSize: 10,
    fontWeight: '800',
    textAlign: 'center',
  },
  setColumn: {
    flex: 0.65,
  },
  inputColumn: {
    flex: 1,
  },
  doneColumn: {
    flex: 0.8,
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#10131A',
    borderRadius: 10,
    paddingVertical: 8,
    marginBottom: 7,
  },
  completedSetRow: {
    borderWidth: 1,
    borderColor: '#536D28',
    backgroundColor: '#1B2515',
  },
  setNumber: {
    color: '#FFFFFF',
    flex: 0.65,
    textAlign: 'center',
    fontWeight: '700',
  },
  numberInput: {
    flex: 1,
    color: '#FFFFFF',
    backgroundColor: '#222630',
    borderRadius: 8,
    textAlign: 'center',
    paddingVertical: 9,
    paddingHorizontal: 2,
    marginHorizontal: 5,
    fontSize: 14,
    minWidth: 0,
  },
  checkButton: {
    flex: 0.8,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 5,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#292D37',
  },
  checkButtonCompleted: {
    backgroundColor: '#A3E635',
  },
  checkText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  checkTextCompleted: {
    color: '#10130B',
  },
  addSetButton: {
    alignSelf: 'flex-start',
    paddingVertical: 10,
    paddingHorizontal: 4,
    marginTop: 4,
  },
  addSetText: {
    color: '#A3E635',
    fontSize: 13,
    fontWeight: '700',
  },
  addExerciseButton: {
    backgroundColor: '#A3E635',
    borderRadius: 14,
    padding: 17,
    alignItems: 'center',
    marginTop: 4,
  },
  addExerciseText: {
    color: '#10130B',
    fontSize: 15,
    fontWeight: '900',
  },
  exerciseSearchInput: {
    backgroundColor: '#0B0D12',
    borderWidth: 1,
    borderColor: '#343946',
    borderRadius: 10,
    color: '#FFFFFF',
    paddingHorizontal: 13,
    paddingVertical: 12,
    marginTop: 12,
    marginBottom: 8,
    fontSize: 14,
  },
  exerciseCount: {
    color: '#A3E635',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
  },
  exerciseOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#282C36',
  },
  optionTextContainer: {
    flex: 1,
  },
  exerciseOptionText: {
    color: '#FFFFFF',
    fontSize: 14,
  },
  optionMuscle: {
    color: '#A3E635',
    fontSize: 11,
    marginTop: 4,
  },
  optionPlus: {
    color: '#A3E635',
    fontSize: 23,
    fontWeight: '700',
    marginLeft: 12,
  },
  cancelButton: {
    alignItems: 'center',
    padding: 14,
    marginTop: 6,
  },
  cancelText: {
    color: '#858B99',
    fontWeight: '700',
  },
  finishButton: {
    backgroundColor: '#252B1D',
    borderWidth: 1,
    borderColor: '#A3E635',
    borderRadius: 14,
    padding: 17,
    alignItems: 'center',
    marginTop: 14,
  },
  finishButtonText: {
    color: '#A3E635',
    fontSize: 15,
    fontWeight: '800',
  },
  footer: {
    color: '#626979',
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 19,
    marginTop: 28,
  },
});
