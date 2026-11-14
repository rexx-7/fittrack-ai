import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Pressable } from '../components/ui/Haptic';
import { glass } from '../constants/glassTheme';
import { FocusGate } from '../components/ui/FocusGate';
import { palette, themedStyles } from '../constants/themes';

const HISTORY_STORAGE_KEY = '@fittrack_ai_workout_history_v1';

const BG = 'transparent';
const CARD = glass.fill;
const TEXT = '#F4F6FA';
const MUTED = '#9AA3B2';
const BORDER = glass.edge;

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

type WorkoutHistoryEntry = {
  id: string;
  date: string;
  day: string;
  exercises: Exercise[];
  completedSets: number;
  totalSets: number;
  totalVolume: number;
};

type ProgressPoint = {
  date: string;
  label: string;
  bestWeight: number;
  bestReps: number;
  volume: number;
};

type Metric = 'weight' | 'reps' | 'volume';

function parseDate(dateString: string): Date {
  const parts = dateString.split('-').map(Number);

  if (
    parts.length === 3 &&
    parts.every(Number.isFinite)
  ) {
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  const date = new Date(dateString);

  return Number.isNaN(date.getTime()) ? new Date() : date;
}

function formatDate(dateString: string): string {
  return parseDate(dateString).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatShortDate(dateString: string): string {
  return parseDate(dateString).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  });
}

function getFilledSets(exercises: Exercise[]) {
  const allSets = exercises.flatMap((exercise) => exercise.sets || []);

  const filledSets = allSets
    .map((set) => ({
      weight: Number(set.weight),
      reps: Number(set.reps),
      completed: set.completed,
    }))
    .filter(
      (set) =>
        Number.isFinite(set.weight) &&
        set.weight > 0 &&
        Number.isFinite(set.reps) &&
        set.reps > 0,
    );

  // Prefer completed sets when at least one is completed.
  // Otherwise, use filled-in sets so older history is still visible.
  const completedSets = filledSets.filter((set) => set.completed);

  return completedSets.length > 0 ? completedSets : filledSets;
}

function ExerciseProgressScreen() {
  const router = useRouter();

  const [history, setHistory] = useState<WorkoutHistoryEntry[]>([]);
  const [selectedExercise, setSelectedExercise] = useState('');
  const [metric, setMetric] = useState<Metric>('weight');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const stored = await AsyncStorage.getItem(
        HISTORY_STORAGE_KEY,
      );

      if (!stored) {
        setHistory([]);
        return;
      }

      const parsed: unknown = JSON.parse(stored);

      if (Array.isArray(parsed)) {
        setHistory(parsed as WorkoutHistoryEntry[]);
      } else {
        setHistory([]);
      }
    } catch (e) {
      console.error('Error loading workout history:', e);
      setError('Unable to load workout history.');
      setHistory([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadHistory();
    }, [loadHistory]),
  );

  // Build a list of unique exercise names from saved workouts.
  const exerciseNames = useMemo(() => {
    const names = new Map<string, string>();

    history.forEach((workout) => {
      (workout.exercises || []).forEach((exercise) => {
        const name = (exercise.name || '').trim();

        if (name) {
          const key = name.toLowerCase();

          if (!names.has(key)) {
            names.set(key, name);
          }
        }
      });
    });

    return Array.from(names.entries())
      .map(([key, name]) => ({ key, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [history]);

  // Automatically select the first exercise if none is selected.
  const activeExercise =
    exerciseNames.find(
      (exercise) => exercise.key === selectedExercise,
    ) || exerciseNames[0];

  const activeExerciseKey = activeExercise?.key || '';

  // Calculate progress for the selected exercise.
  const points = useMemo<ProgressPoint[]>(() => {
    if (!activeExerciseKey) {
      return [];
    }

    return history
      .map((workout) => {
        const matchingExercises = (
          workout.exercises || []
        ).filter(
          (exercise) =>
            (exercise.name || '').trim().toLowerCase() ===
            activeExerciseKey,
        );

        if (matchingExercises.length === 0) {
          return null;
        }

        const sets = getFilledSets(matchingExercises);

        if (sets.length === 0) {
          return null;
        }

        const bestWeight = Math.max(
          ...sets.map((set) => set.weight),
        );

        const bestReps = Math.max(
          ...sets.map((set) => set.reps),
        );

        const volume = sets.reduce(
          (total, set) => total + set.weight * set.reps,
          0,
        );

        return {
          date: workout.date,
          label: formatShortDate(workout.date),
          bestWeight,
          bestReps,
          volume,
        };
      })
      .filter(
        (point): point is ProgressPoint => point !== null,
      )
      .sort(
        (a, b) =>
          parseDate(a.date).getTime() -
          parseDate(b.date).getTime(),
      );
  }, [history, activeExerciseKey]);

  const latestPoint =
    points.length > 0 ? points[points.length - 1] : null;

  const bestWeight =
    points.length > 0
      ? Math.max(...points.map((point) => point.bestWeight))
      : 0;

  const bestReps =
    points.length > 0
      ? Math.max(...points.map((point) => point.bestReps))
      : 0;

  const getMetricValue = (point: ProgressPoint) => {
    if (metric === 'weight') {
      return point.bestWeight;
    }

    if (metric === 'reps') {
      return point.bestReps;
    }

    return point.volume;
  };

  const metricTitle =
    metric === 'weight'
      ? 'Best Weight (kg)'
      : metric === 'reps'
        ? 'Best Reps'
        : 'Training Volume (kg × reps)';

  const chartPoints = points.slice(-8);

  const maximumValue = Math.max(
    1,
    ...chartPoints.map(getMetricValue),
  );

  const formatMetricValue = (value: number) => {
    return Number.isInteger(value)
      ? String(value)
      : value.toFixed(1);
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <Pressable
            onPress={() => router.back()}
            style={styles.backButton}
          >
            <Text style={styles.backText}>‹ Back</Text>
          </Pressable>

          <Text style={styles.eyebrow}>FITTRACK AI</Text>

          <Text style={styles.title}>
            Exercise Progress
          </Text>

          <Text style={styles.subtitle}>
            Track your strength and monitor your progress.
          </Text>
        </View>

        {/* Loading */}
        {loading ? (
          <View style={styles.centerCard}>
            <ActivityIndicator
              size="large"
              color={palette.accent}
            />

            <Text style={styles.mutedText}>
              Loading your workout history...
            </Text>
          </View>
        ) : error ? (
          <View style={styles.card}>
            <Text style={styles.errorText}>{error}</Text>

            <Pressable
              onPress={loadHistory}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>
                Try Again
              </Text>
            </Pressable>
          </View>
        ) : exerciseNames.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              No Workout History Yet
            </Text>

            <Text style={styles.bodyText}>
              Complete a workout and save exercises with
              weights and reps. Your exercise progress will
              appear here.
            </Text>

            <Pressable
              onPress={() => router.push('/workout')}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>
                Go to Workout
              </Text>
            </Pressable>
          </View>
        ) : (
          <>
            {/* Exercise Selector */}
            <Text style={styles.sectionLabel}>
              SELECT EXERCISE
            </Text>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipRow}
            >
              {exerciseNames.map((exercise) => {
                const isSelected =
                  exercise.key === activeExerciseKey;

                return (
                  <Pressable
                    key={exercise.key}
                    onPress={() =>
                      setSelectedExercise(exercise.key)
                    }
                    style={[
                      styles.chip,
                      isSelected && styles.chipSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        isSelected &&
                          styles.chipTextSelected,
                      ]}
                    >
                      {exercise.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Summary Cards */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {activeExercise?.name}
              </Text>

              <Text style={styles.mutedText}>
                {points.length}{' '}
                recorded session
                {points.length === 1 ? '' : 's'}
              </Text>

              <View style={styles.statsRow}>
                <View style={styles.statBox}>
                  <Text style={styles.statValue}>
                    {bestWeight} kg
                  </Text>

                  <Text style={styles.statLabel}>
                    Best Weight
                  </Text>
                </View>

                <View style={styles.statBox}>
                  <Text style={styles.statValue}>
                    {bestReps}
                  </Text>

                  <Text style={styles.statLabel}>
                    Most Reps
                  </Text>
                </View>

                <View style={styles.statBox}>
                  <Text style={styles.statValue}>
                    {latestPoint
                      ? `${latestPoint.bestWeight} kg`
                      : '—'}
                  </Text>

                  <Text style={styles.statLabel}>
                    Latest Weight
                  </Text>
                </View>
              </View>
            </View>

            {/* Metric Selector */}
            <Text style={styles.sectionLabel}>
              PROGRESS METRIC
            </Text>

            <View style={styles.metricRow}>
              {(
                ['weight', 'reps', 'volume'] as Metric[]
              ).map((value) => {
                const isSelected = metric === value;

                return (
                  <Pressable
                    key={value}
                    onPress={() => setMetric(value)}
                    style={[
                      styles.metricButton,
                      isSelected &&
                        styles.metricButtonSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.metricText,
                        isSelected &&
                          styles.metricTextSelected,
                      ]}
                    >
                      {value === 'weight'
                        ? 'Weight'
                        : value === 'reps'
                          ? 'Reps'
                          : 'Volume'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Progress Chart */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>
                {metricTitle}
              </Text>

              {chartPoints.length === 0 ? (
                <Text style={styles.bodyText}>
                  No recorded weights or reps are available
                  for this exercise yet.
                </Text>
              ) : chartPoints.length === 1 ? (
                <View style={styles.singleResult}>
                  <Text style={styles.singleValue}>
                    {formatMetricValue(
                      getMetricValue(chartPoints[0]),
                    )}
                  </Text>

                  <Text style={styles.mutedText}>
                    {chartPoints[0].label}
                  </Text>

                  <Text style={styles.bodyText}>
                    Record this exercise in another workout
                    to start seeing a trend.
                  </Text>
                </View>
              ) : (
                <>
                  <Text style={styles.mutedText}>
                    Showing your last {chartPoints.length}{' '}
                    recorded sessions
                  </Text>

                  <View style={styles.chart}>
                    {chartPoints.map((point, index) => {
                      const value = getMetricValue(point);

                      const barHeight = Math.max(
                        8,
                        (value / maximumValue) * 145,
                      );

                      return (
                        <View
                          key={`${point.date}-${index}`}
                          style={styles.barColumn}
                        >
                          <Text style={styles.barValue}>
                            {formatMetricValue(value)}
                          </Text>

                          <View style={styles.barTrack}>
                            <View
                              style={[
                                styles.bar,
                                { height: barHeight },
                              ]}
                            />
                          </View>

                          <Text style={styles.barDate}>
                            {point.label}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </>
              )}
            </View>

            {/* Session History */}
            <Text style={styles.sectionLabel}>
              RECENT SESSIONS
            </Text>

            {points.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.bodyText}>
                  No sets with recorded weights and reps
                  were found for this exercise.
                </Text>
              </View>
            ) : (
              points
                .slice()
                .reverse()
                .map((point, index) => (
                  <View
                    key={`${point.date}-${index}`}
                    style={styles.sessionRow}
                  >
                    <View style={styles.sessionInfo}>
                      <Text style={styles.sessionDate}>
                        {formatDate(point.date)}
                      </Text>

                      <Text style={styles.mutedText}>
                        Best set: {point.bestWeight} kg ×{' '}
                        {point.bestReps} reps
                      </Text>
                    </View>

                    <View style={styles.volumeBadge}>
                      <Text style={styles.volumeValue}>
                        {Math.round(
                          point.volume,
                        ).toLocaleString()}
                      </Text>

                      <Text style={styles.volumeLabel}>
                        Volume
                      </Text>
                    </View>
                  </View>
                ))
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = themedStyles(() => ({
  screen: {
    flex: 1,
    backgroundColor: BG,
  },

  content: {
    padding: 20,
    paddingBottom: 45,
    gap: 14,
  },

  header: {
    marginBottom: 4,
  },

  backButton: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 2,
    marginBottom: 12,
  },

  backText: {
    color: palette.accent,
    fontSize: 15,
    fontWeight: '700',
  },

  eyebrow: {
    color: palette.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 7,
  },

  title: {
    color: TEXT,
    fontSize: 28,
    fontWeight: '800',
  },

  subtitle: {
    color: MUTED,
    fontSize: 14,
    marginTop: 6,
    lineHeight: 21,
  },

  sectionLabel: {
    color: MUTED,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.3,
    marginTop: 8,
  },

  card: {
    backgroundColor: CARD, ...glass.web,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: BORDER, ...glass.lit,
    gap: 12,
  },

  centerCard: {
    backgroundColor: CARD, ...glass.web,
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },

  cardTitle: {
    color: TEXT,
    fontSize: 17,
    fontWeight: '800',
  },

  bodyText: {
    color: MUTED,
    fontSize: 14,
    lineHeight: 21,
  },

  mutedText: {
    color: MUTED,
    fontSize: 12,
    lineHeight: 18,
  },

  errorText: {
    color: '#FCA5A5',
    fontSize: 14,
  },

  chipRow: {
    gap: 8,
    paddingVertical: 2,
  },

  chip: {
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: CARD, ...glass.web,
    borderWidth: 1,
    borderColor: BORDER, ...glass.lit,
  },

  chipSelected: {
    backgroundColor: palette.accent,
    borderColor: palette.accent,
  },

  chipText: {
    color: TEXT,
    fontSize: 12,
    fontWeight: '700',
  },

  chipTextSelected: {
    color: '#151922',
  },

  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },

  statBox: {
    flex: 1,
    minWidth: 0,
    backgroundColor: glass.fillInset,
    borderRadius: 12,
    padding: 10,
  },

  statValue: {
    color: palette.accent,
    fontSize: 15,
    fontWeight: '800',
  },

  statLabel: {
    color: MUTED,
    fontSize: 10,
    marginTop: 5,
  },

  metricRow: {
    flexDirection: 'row',
    gap: 8,
  },

  metricButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: CARD, ...glass.web,
    borderWidth: 1,
    borderColor: BORDER, ...glass.lit,
  },

  metricButtonSelected: {
    backgroundColor: glass.tint,
    borderColor: palette.accent,
  },

  metricText: {
    color: MUTED,
    fontSize: 13,
    fontWeight: '700',
  },

  metricTextSelected: {
    color: palette.accent,
  },

  singleResult: {
    alignItems: 'center',
    paddingVertical: 20,
    gap: 8,
  },

  singleValue: {
    color: palette.accent,
    fontSize: 36,
    fontWeight: '900',
  },

  chart: {
    minHeight: 205,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    gap: 7,
    paddingTop: 18,
  },

  barColumn: {
    flex: 1,
    alignItems: 'center',
    minWidth: 0,
  },

  barValue: {
    color: TEXT,
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 6,
  },

  barTrack: {
    height: 150,
    width: '70%',
    maxWidth: 32,
    justifyContent: 'flex-end',
    backgroundColor: glass.fillRaised,
    borderRadius: 8,
    overflow: 'hidden',
  },

  bar: {
    width: '100%',
    backgroundColor: palette.accent,
    borderRadius: 8,
  },

  barDate: {
    color: MUTED,
    fontSize: 9,
    marginTop: 7,
  },

  sessionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: CARD, ...glass.web,
    borderWidth: 1,
    borderColor: BORDER, ...glass.lit,
  },

  sessionInfo: {
    flex: 1,
    gap: 5,
  },

  sessionDate: {
    color: TEXT,
    fontSize: 14,
    fontWeight: '700',
  },

  volumeBadge: {
    alignItems: 'flex-end',
  },

  volumeValue: {
    color: palette.accent,
    fontSize: 14,
    fontWeight: '800',
  },

  volumeLabel: {
    color: MUTED,
    fontSize: 10,
    marginTop: 3,
  },

  primaryButton: {
    alignItems: 'center',
    backgroundColor: palette.accent,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },

  primaryButtonText: {
    color: '#151922',
    fontWeight: '800',
    fontSize: 14,
  },
}));

export default function ExerciseProgressScreenGated() {
  return (
    <FocusGate>
      <ExerciseProgressScreen />
    </FocusGate>
  );
}
