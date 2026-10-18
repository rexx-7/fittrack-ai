import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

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

const EXERCISE_LIBRARY: { name: string; muscle: string }[] = [
  { name: 'Barbell Bench Press', muscle: 'Chest' },
  { name: 'Incline Dumbbell Press', muscle: 'Chest' },
  { name: 'Incline Plate-Loaded Chest Press', muscle: 'Chest' },
  { name: 'Iso-Lateral Chest Press', muscle: 'Chest' },
  { name: 'Cable Chest Fly', muscle: 'Chest' },
  { name: 'Dumbbell Skull Crusher', muscle: 'Triceps' },
  { name: 'Overhead Triceps Extension', muscle: 'Triceps' },
  { name: 'Triceps Rope Pushdown', muscle: 'Triceps' },
  { name: 'Seated Dip Machine', muscle: 'Triceps' },
  { name: 'Lat Pulldown', muscle: 'Back' },
  { name: 'Seated Cable Row', muscle: 'Back' },
  { name: 'T-Bar Row', muscle: 'Back' },
  { name: 'Chest-Supported Row', muscle: 'Back' },
  { name: '45° Back Extension', muscle: 'Back' },
  { name: 'Dumbbell Biceps Curl', muscle: 'Biceps' },
  { name: 'Hammer Curl', muscle: 'Biceps' },
  { name: 'Preacher Curl', muscle: 'Biceps' },
  { name: 'Dumbbell Shoulder Press', muscle: 'Shoulders' },
  { name: 'Shoulder Press Machine', muscle: 'Shoulders' },
  { name: 'Dumbbell Lateral Raise', muscle: 'Shoulders' },
  { name: 'Rear Delt Fly', muscle: 'Shoulders' },
  { name: 'Abdominal Crunch Machine', muscle: 'Abs' },
  { name: 'Plank', muscle: 'Abs' },
  { name: 'Hanging Knee Raise', muscle: 'Abs' },
  { name: 'Barbell Squat', muscle: 'Legs' },
  { name: 'Leg Press', muscle: 'Legs' },
  { name: 'Romanian Deadlift', muscle: 'Legs' },
  { name: 'Leg Curl', muscle: 'Legs' },
  { name: 'Leg Extension', muscle: 'Legs' },
  { name: 'Seated Calf Raise', muscle: 'Legs' },
];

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

export default function WorkoutScreen() {
  const router = useRouter();
  const [plan, setPlan] = useState<DayPlan>(DEFAULT_PLAN);
  const [selectedDay, setSelectedDay] = useState<string>(getTodayName());
  const [sessions, setSessions] = useState<Record<string, Exercise[]>>({});
  const [showExerciseList, setShowExerciseList] = useState(false);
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
        selectedMuscles.includes(item.muscle)
      ),
    [selectedMuscles]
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
          onPress={() => setShowExerciseList(true)}
        >
          <Text style={styles.addExerciseText}>+ Add Exercise</Text>
        </TouchableOpacity>
      )}

      {showExerciseList && (
        <View style={styles.exerciseCard}>
          <Text style={styles.cardTitle}>Choose an Exercise</Text>
          <Text style={styles.description}>
            Only exercises matching {selectedDay}'s assigned muscle groups are
            shown.
          </Text>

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
            onPress={() => setShowExerciseList(false)}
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
