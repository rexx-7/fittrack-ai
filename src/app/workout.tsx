import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { VideoView, useVideoPlayer } from 'expo-video';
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
import exerciseCatalogue from '../data/exerciseCatalogue.json';
import { glass } from '../constants/glassTheme';
import { FocusGate } from '../components/ui/FocusGate';
import { palette, themedStyles } from '../constants/themes';

// Public ImageKit delivery endpoint. No private API key belongs in this app.
const IMAGEKIT_ENDPOINT = 'https://ik.imagekit.io/rexy';

type RemoteExerciseMedia = { still: string; clip: string };
function getExerciseMediaById(id: string): RemoteExerciseMedia {
  const safeId = String(id ?? '').trim();
  return {
    still: safeId ? `${IMAGEKIT_ENDPOINT}/fittrack-exercises/still/${safeId}.webp` : '',
    clip: safeId ? `${IMAGEKIT_ENDPOINT}/fittrack-exercises/clip/${safeId}.mp4` : '',
  };
}

// A failed/missing remote thumbnail should never break the exercise list.
function ExerciseListThumbnail({ uri }: { uri: string }) {
  const [failed, setFailed] = useState(!uri);

  useEffect(() => {
    setFailed(!uri);
  }, [uri]);

  if (failed || !uri) {
    return (
      <View style={styles.exerciseOptionImageFallback}>
        <Text style={styles.exerciseOptionImageFallbackText}>FIT</Text>
      </View>
    );
  }

  return (
    <Image
      source={{ uri }}
      style={styles.exerciseOptionImage}
      resizeMode="cover"
      onError={() => setFailed(true)}
    />
  );
}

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
  catalogueId?: string;
  equipment?: string;
  description?: string;
  instructions?: string[];
};

type CatalogueExercise = {
  id: string;
  name: string;
  bodyPart: string;
  equipment: string;
  target: string;
  secondaryMuscles?: string[];
  category?: string;
  description?: string;
  instructions?: string[];
};

const CATALOGUE_MUSCLE_MAP: Record<string, string> = {
  chest: 'Chest', pectorals: 'Chest',
  triceps: 'Triceps', 'upper arms': 'Biceps', biceps: 'Biceps',
  back: 'Back', lats: 'Back', traps: 'Back',
  shoulders: 'Shoulders', delts: 'Shoulders',
  waist: 'Abs', abs: 'Abs', core: 'Abs',
  'upper legs': 'Legs', 'lower legs': 'Legs', quads: 'Legs',
  glutes: 'Legs', hamstrings: 'Legs', calves: 'Legs',
  cardio: 'Legs', neck: 'Shoulders', 'lower arms': 'Biceps',
  'upper back': 'Back', spine: 'Back', 'levator scapulae': 'Shoulders',
  'serratus anterior': 'Chest', forearms: 'Biceps', abductors: 'Legs',
  adductors: 'Legs', 'cardiovascular system': 'Legs', 'full body': 'Legs',
};

function catalogueMuscle(item: CatalogueExercise): string {
  const candidates = [item.target, item.bodyPart];
  for (const candidate of candidates) {
    const key = String(candidate ?? '').toLowerCase().trim();
    if (CATALOGUE_MUSCLE_MAP[key]) return CATALOGUE_MUSCLE_MAP[key];
  }
  return 'Back';
}

function ExerciseDemoVideo({ source, label }: { source: string; label: string }) {
  const player = useVideoPlayer(source, (instance) => {
    // Muted playback is the most reliable option for autoplay on mobile/web.
    instance.muted = true;
    instance.loop = true;
  });

  // Start playback after the player has been created, and stop it when this
  // card unmounts so off-screen exercise cards do not keep playing forever.
  useEffect(() => {
    player.muted = true;
    player.loop = true;
    player.play();
    return () => {
      player.pause();
    };
  }, [player, source]);

  return (
    <VideoView
      player={player}
      style={styles.exerciseDemoVideo}
      contentFit="contain"
      nativeControls={false}
      accessibilityLabel={`${label} demonstration video`}
    />
  );
}

type DayPlan = Record<string, string[]>;

const PLAN_STORAGE_KEY = '@fittrack_ai_weekly_plan_v1';
const SESSION_STORAGE_KEY = '@fittrack_ai_workout_sessions_v1';
const HISTORY_STORAGE_KEY = '@fittrack_ai_workout_history_v1';

/** Per-exercise media registry. Add entries only after the files exist. */
type ExerciseMedia = { anatomy?: ImageSourcePropType; demo?: ImageSourcePropType };
const EXERCISE_MEDIA: Record<string, ExerciseMedia> = {
  'barbell bench press': {
    anatomy: require('../../assets/exercises/barbell-bench-press-muscles.webp'),
    demo: require('../../assets/exercises/barbell-bench-press-demo.gif'),
    // Uncomment after adding assets/exercises/barbell-bench-press.gif:
    // demo: require('../../assets/exercises/barbell-bench-press.gif'),
  },
  // Example for each additional exercise (copy the exact catalogue name, lowercase):
  // 'cable one arm lat pulldown': {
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

// Exercise names, equipment and muscle groups now come only from the
// catalogue (browse/*.md -> data/exerciseCatalogue.json), exactly as spelled there.

// Punctuation/case-insensitive key, only used to match saved workouts and search.
function exerciseNameKey(name: string): string {
  return String(name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

const CATALOGUE_EXERCISES = (exerciseCatalogue as CatalogueExercise[])
  .filter(
    (item) =>
      item != null &&
      typeof item.name === 'string' &&
      item.name.trim().length > 0
  )
  .map((item) => ({
    name: item.name.trim(),
    muscle: catalogueMuscle(item),
    catalogueId: String(item.id ?? '').padStart(4, '0'),
    equipment: item.equipment,
    description: item.description,
    instructions: item.instructions,
  }));
function resolveCatalogueId(exercise: Exercise): string | undefined {
  if (exercise.catalogueId) return String(exercise.catalogueId).padStart(4, '0');
  const match = CATALOGUE_EXERCISES.find(
    (item) => exerciseNameKey(item.name) === exerciseNameKey(exercise.name) && item.muscle === exercise.muscle
  );
  return match?.catalogueId;
}

const EXERCISE_LIBRARY = Array.from(
  new Map(
    CATALOGUE_EXERCISES.map((item) => [`${item.muscle}:${exerciseNameKey(item.name)}`, item])
  ).values()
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

function createExercise(name: string, muscle: string, catalogueItem?: (typeof CATALOGUE_EXERCISES)[number]): Exercise {
  return {
    id: `${Date.now()}-${Math.random()}`,
    name,
    muscle,
    ...(catalogueItem ? {
      catalogueId: catalogueItem.catalogueId,
      equipment: catalogueItem.equipment,
      description: catalogueItem.description,
      instructions: catalogueItem.instructions,
    } : {}),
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

function WorkoutScreen() {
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
        exerciseNameKey(item.name).includes(exerciseNameKey(exerciseSearch))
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
    const catalogueItem = CATALOGUE_EXERCISES.find(
      (item) => exerciseNameKey(item.name) === exerciseNameKey(name) && item.muscle === muscle
    );
    updateCurrentSession((current) => [
      ...current,
      createExercise(name, muscle, catalogueItem),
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
          <ActivityIndicator color={palette.accent} />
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
            <View style={[styles.exerciseMediaCard, styles.exerciseDemoFullWidth]}>
              <Text style={styles.exerciseMediaTitle}>EXERCISE DEMONSTRATION</Text>
              {(resolveCatalogueId(exercise) && getExerciseMediaById(resolveCatalogueId(exercise)!).clip) ? (
                <ExerciseDemoVideo
                  source={getExerciseMediaById(resolveCatalogueId(exercise)!).clip}
                  label={exercise.name}
                />
              ) : EXERCISE_MEDIA[exercise.name]?.demo ? (
                <Image source={EXERCISE_MEDIA[exercise.name].demo!} style={styles.exerciseDemoGif} resizeMode="contain" accessibilityLabel={`${exercise.name} demonstration GIF`} />
              ) : (
                <View style={styles.mediaFallback}>
                  <Text style={styles.mediaFallbackTitle}>No demo available</Text>
                  <Text style={styles.mediaFallbackText}>This exercise has no catalogue video.</Text>
                </View>
              )}
            </View>
          </View>
          {(exercise.equipment || exercise.description || (exercise.instructions?.length ?? 0) > 0) && (
            <View style={styles.muscleTargetPanel}>
              <Text style={styles.musclePanelTitle}>EXERCISE GUIDE</Text>
              {exercise.equipment ? <Text style={styles.description}>Equipment: {exercise.equipment}</Text> : null}
              {exercise.description ? <Text style={styles.description}>{exercise.description}</Text> : null}
              {exercise.instructions?.length ? (
                <View style={{ marginTop: 8 }}>
                  {exercise.instructions.map((instruction, index) => (
                    <Text key={`${exercise.id}-instruction-${index}`} style={styles.description}>
                      {index + 1}. {instruction}
                    </Text>
                  ))}
                </View>
              ) : null}
            </View>
          )}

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
                selectionColor={palette.accent}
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
                selectionColor={palette.accent}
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
            availableExercises.map((item, index) => (
    <TouchableOpacity
      key={`${item.muscle}:${item.name}:${index}`}
      style={styles.exerciseOption}
      onPress={() => addExercise(item.name, item.muscle)}
              >
                <ExerciseListThumbnail
  uri={getExerciseMediaById(
    CATALOGUE_EXERCISES.find(
      (catalogueItem) =>
        exerciseNameKey(catalogueItem.name) === exerciseNameKey(item.name) &&
        catalogueItem.muscle === item.muscle
    )?.catalogueId ?? ''
  ).still}
/>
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

const styles = themedStyles(() => ({
  screen: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  container: {
    padding: 20,
    paddingTop: 55,
    paddingBottom: 220,
    maxWidth: 760,
    width: '100%',
    alignSelf: 'center',
  },
  eyebrow: {
    color: palette.accent,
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
    backgroundColor: glass.fill, ...glass.web,
    borderWidth: 1,
    borderColor: glass.tintEdge,
    borderRadius: 11,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 16,
  },
  historyButtonText: {
    color: palette.accent,
    fontSize: 13,
    fontWeight: '800',
  },
    progressButton: {
    alignSelf: 'flex-start',
    backgroundColor: glass.fill, ...glass.web,
    borderWidth: 1,
    borderColor: glass.tintEdge,
    borderRadius: 11,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 16,
    marginTop: -8,
  },
  progressButtonText: {
    color: palette.accent,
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
    backgroundColor: glass.fill, ...glass.web,
    borderWidth: 1,
    borderColor: glass.edge, ...glass.lit,
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  dayButtonActive: {
    backgroundColor: palette.alpha(0.92),
    borderColor: palette.accentLight,
    shadowColor: palette.accent,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 9,
    elevation: 3,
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
    backgroundColor: glass.fill, ...glass.web,
    borderWidth: 1,
    borderColor: glass.edge, ...glass.lit,
    borderRadius: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
    elevation: 6,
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
    backgroundColor: palette.alpha(0.12),
    borderRadius: 9,
  },
  editButtonText: {
    color: palette.accent,
    fontSize: 12,
    fontWeight: '800',
  },
  editor: {
    borderTopWidth: 1,
    borderTopColor: glass.edge,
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
    borderColor: 'rgba(255, 255, 255, 0.18)',
    backgroundColor: glass.fillInset,
    borderRadius: 20,
    paddingVertical: 9,
    paddingHorizontal: 12,
  },
  chipActive: {
    borderColor: palette.accent,
    backgroundColor: palette.alpha(0.16),
  },
  chipText: {
    color: '#C3C7D1',
    fontSize: 12,
    fontWeight: '700',
  },
  chipTextActive: {
    color: palette.accentLight,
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
    backgroundColor: palette.alpha(0.10),
    borderRadius: 20,
    paddingVertical: 7,
    paddingHorizontal: 11,
  },
  musclePillText: {
    color: palette.accentLight,
    fontSize: 11,
    fontWeight: '700',
  },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: glass.fill, ...glass.web,
    borderWidth: 1,
    borderColor: glass.edge, ...glass.lit,
    borderRadius: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
    elevation: 6,
    paddingVertical: 20,
    marginBottom: 22,
  },
  summaryItem: {
    alignItems: 'center',
    flex: 1,
  },
  summaryNumber: {
    color: palette.accent,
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
    backgroundColor: glass.fillRaised,
  },
  loadingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: glass.fill, ...glass.web,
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
    backgroundColor: glass.fill, ...glass.web,
    borderWidth: 1,
    borderColor: glass.edge, ...glass.lit,
    borderRadius: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
    elevation: 6,
    padding: 24,
    marginBottom: 20,
  },
  emptyIcon: {
    fontSize: 38,
    marginBottom: 12,
  },
  exerciseCard: {
    backgroundColor: glass.fill, ...glass.web,
    borderWidth: 1,
    borderColor: glass.edge, ...glass.lit,
    borderRadius: 20,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 18,
    elevation: 6,
    padding: 16,
    marginBottom: 16,
  },
  gifCaption: {
    color: '#858B99', fontSize: 9, fontWeight: '800', letterSpacing: 1.1,
    textAlign: 'center', paddingBottom: 10,
  },
  anatomyWrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', backgroundColor: glass.fillInset, borderRadius: 12, padding: 8, marginBottom: 12, borderWidth: 1, borderColor: glass.edge },
  anatomyFigure: { flex: 1, alignItems: 'center' },
  anatomyLabel: { color: '#8D98A9', fontSize: 9, fontWeight: '900', letterSpacing: 1.4 },
  anatomyLegend: { position: 'absolute', bottom: 5, right: 8, flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDotPrimary: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#F05252' },
  legendDotSecondary: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#F59E0B', marginLeft: 8, marginRight: 4 },
  legendDotBase: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#C7D0DC', marginLeft: 5 },
  legendText: { color: '#8D98A9', fontSize: 8 },
  muscleMiniDiagram: { width: 30, height: 34, alignItems: 'center', justifyContent: 'center' },
  muscleMiniBody: { width: 14, height: 28, borderRadius: 7, backgroundColor: '#AAB6C5', borderWidth: 1, borderColor: glass.edge },
  muscleMiniHighlight: { position: 'absolute', top: 8, width: 17, height: 7, borderRadius: 5, backgroundColor: '#F05252' },
  muscleTargetPanel: {
    backgroundColor: glass.fillInset, borderRadius: 13, padding: 12, marginBottom: 16,
    borderWidth: 1, borderColor: glass.edge,
  },
  musclePanelTitle: { color: '#FFFFFF', fontSize: 11, fontWeight: '900', letterSpacing: 1.2 },
  musclePanelSubtitle: { color: '#858B99', fontSize: 11, marginTop: 4, marginBottom: 10 },
  muscleTargetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  muscleTargetItem: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(255, 255, 255, 0.055)',
    borderRadius: 10, padding: 8, minWidth: '47%', flexGrow: 1, flexBasis: '47%',
    borderWidth: 1, borderColor: glass.edge,
  },
  muscleIconBox: {
    width: 38, height: 38, borderRadius: 9, backgroundColor: glass.fillRaised,
    alignItems: 'center', justifyContent: 'center',
  },
  muscleIconBoxPrimary: { backgroundColor: palette.alpha(0.13), borderWidth: 1, borderColor: glass.tintEdge },
  muscleIcon: { fontSize: 21 },
  muscleTargetText: { flex: 1 },
  muscleTargetName: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  muscleTargetRole: { color: '#858B99', fontSize: 9, fontWeight: '800', marginTop: 3, letterSpacing: 0.7 },
  primaryRole: { color: palette.accent },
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
    color: palette.accent,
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
    backgroundColor: glass.danger,
    borderRadius: 8,
  },
  removeText: {
    color: '#FCA5A5',
    fontSize: 11,
    fontWeight: '700',
  },
  exerciseMediaRow: { flexDirection: 'row', gap: 10, marginTop: 12, marginBottom: 12 },
  exerciseMediaCard: { flex: 1, minWidth: 0, backgroundColor: glass.fillInset, borderWidth: 1, borderColor: glass.edge, borderRadius: 12, padding: 8 },
  exerciseDemoFullWidth: { flex: 1, width: '100%' },
  exerciseMediaTitle: { color: palette.accent, fontSize: 9, fontWeight: '900', letterSpacing: 1, marginBottom: 7 },
  exerciseAnatomyImage: { width: '100%', height: 190 },
  exerciseDemoGif: { width: '100%', height: 190 },
  exerciseDemoVideo: { width: '100%', height: 190, backgroundColor: glass.fillInset, borderRadius: 8 },
  mediaFallback: { height: 190, alignItems: 'center', justifyContent: 'center', padding: 10, borderRadius: 8, backgroundColor: glass.fillInset, borderWidth: 1, borderColor: glass.edge },
  mediaFallbackTitle: { color: '#C7D0DC', fontSize: 12, fontWeight: '800', textAlign: 'center', marginBottom: 5 },
  mediaFallbackText: { color: '#8D98A9', fontSize: 10, textAlign: 'center', lineHeight: 15 },
  exerciseGifContainer: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: glass.fill, ...glass.web,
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
    backgroundColor: glass.fillInset,
    borderRadius: 10,
    paddingVertical: 8,
    marginBottom: 7,
  },
  completedSetRow: {
    borderWidth: 1,
    borderColor: glass.tintEdge,
    backgroundColor: glass.tint,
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
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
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
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
  },
  checkButtonCompleted: {
    backgroundColor: palette.accent,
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
    color: palette.accent,
    fontSize: 13,
    fontWeight: '700',
  },
  addExerciseButton: {
    backgroundColor: palette.alpha(0.94),
    borderWidth: 1,
    borderColor: palette.accentLight,
    shadowColor: palette.accent,
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 4,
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
    backgroundColor: glass.fillInset,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: 10,
    color: '#FFFFFF',
    paddingHorizontal: 13,
    paddingVertical: 12,
    marginTop: 12,
    marginBottom: 8,
    fontSize: 14,
  },
  exerciseCount: {
    color: palette.accent,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
  },
  exerciseOption: {
  flexDirection: 'row',
  justifyContent: 'flex-start',
  alignItems: 'center',
  width: '100%',
  minHeight: 72,
  paddingVertical: 10,
  paddingHorizontal: 12,
  gap: 12,
  borderBottomWidth: 1,
  borderBottomColor: glass.edge,
},
  exerciseOptionImage: {
    width: 48,
    height: 48,
    borderRadius: 8,
    backgroundColor: glass.fillRaised,
    marginRight: 12,
  },
  exerciseOptionImageFallback: {
    width: 48,
    height: 48,
    borderRadius: 8,
    backgroundColor: glass.fillRaised,
    borderWidth: 1,
    borderColor: glass.edge,
    marginRight: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exerciseOptionImageFallbackText: {
    color: palette.accent,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  optionTextContainer: {
    flex: 1,
  },
  exerciseOptionText: {
    color: '#FFFFFF',
    fontSize: 14,
  },
  optionMuscle: {
    color: palette.accent,
    fontSize: 11,
    marginTop: 4,
  },
  optionPlus: {
    color: palette.accent,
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
    backgroundColor: palette.alpha(0.10),
    borderWidth: 1,
    borderColor: palette.accent,
    borderRadius: 14,
    padding: 17,
    alignItems: 'center',
    marginTop: 14,
  },
  finishButtonText: {
    color: palette.accent,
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
}));

export default function WorkoutScreenGated() {
  return (
    <FocusGate>
      <WorkoutScreen />
    </FocusGate>
  );
}
