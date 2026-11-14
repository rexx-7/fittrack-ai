
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Pressable } from '../components/ui/Haptic';

import { CoachCard } from '../components/home/CoachCard';
import { DailyStackCard } from '../components/home/DailyStackCard';
import { QuickActions } from '../components/home/QuickActions';
import { WeekCard } from '../components/home/WeekCard';
import { GlassButton, GlassCard } from '../components/ui/Glass';
import { glass } from '../constants/glassTheme';
import { FocusGate } from '../components/ui/FocusGate';
import { StepsCard } from '../components/ui/StepsCard';
import { palette, themedStyles } from '../constants/themes';
import { useFitnessData } from '../hooks/use-fitness-data';
import { recordWaterDay } from '../lib/storage';

type DayName =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

type DayPlan = Record<DayName, string[]>;

type FoodEntry = {
  entryId: string;
  date: string;
  meal: string;
  quantity: number;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
};

type NutritionTotals = {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
};

type WeightEntry = {
  id: string;
  date: string;
  weight: number;
};

type UserProfile = {
  name?: string;
  currentWeight?: string;
  targetWeight?: string;
  calories?: string;
  protein?: string;
  carbs?: string;
  fats?: string;
};

type NutritionTargets = {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
};

const PLAN_STORAGE_KEY = '@fittrack_ai_weekly_plan_v1';
const FOOD_STORAGE_KEY = '@fittrack_ai_food_entries_v1';
const WEIGHT_STORAGE_KEY = '@fittrack_ai_weight_history_v1';
const PROFILE_STORAGE_KEY = '@fittrack_ai_profile_v1';
const WATER_STORAGE_KEY = '@fittrack_ai_water_log_v1';

const DEFAULT_TARGETS: NutritionTargets = {
  calories: 2900,
  protein: 110,
  carbs: 380,
  fats: 90,
};

const DEFAULT_PLAN: DayPlan = {
  Monday: ['Chest', 'Triceps'],
  Tuesday: ['Back', 'Biceps'],
  Wednesday: ['Shoulders', 'Abs'],
  Thursday: ['Chest', 'Triceps'],
  Friday: ['Back', 'Biceps'],
  Saturday: ['Legs', 'Shoulders'],
  Sunday: [],
};

const DAY_NAMES: DayName[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const EMPTY_TOTALS: NutritionTotals = {
  calories: 0,
  protein: 0,
  carbs: 0,
  fats: 0,
};

function getTodayName(): DayName {
  return DAY_NAMES[new Date().getDay()];
}

function getLocalDate(): string {
  const date = new Date();

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function formatWorkoutTitle(groups: string[]): string {
  return groups.length === 0 ? 'Rest Day' : groups.join(' + ');
}

function calculateTotals(entries: FoodEntry[]): NutritionTotals {
  return entries.reduce(
    (totals, entry) => {
      const quantity = Number(entry.quantity) || 0;

      return {
        calories: totals.calories + (Number(entry.calories) || 0) * quantity,
        protein: totals.protein + (Number(entry.protein) || 0) * quantity,
        carbs: totals.carbs + (Number(entry.carbs) || 0) * quantity,
        fats: totals.fats + (Number(entry.fats) || 0) * quantity,
      };
    },
    { ...EMPTY_TOTALS },
  );
}

function progressWidth(value: number, target: number): `${number}%` {
  const percentage = target > 0 ? (value / target) * 100 : 0;
  return `${Math.max(0, Math.min(percentage, 100))}%`;
}

function getLatestWeight(entries: unknown): number {
  if (!Array.isArray(entries)) return 57;

  const validEntries = entries.filter(
    (entry): entry is WeightEntry =>
      entry !== null &&
      typeof entry === 'object' &&
      typeof entry.date === 'string' &&
      typeof entry.weight === 'number' &&
      Number.isFinite(entry.weight) &&
      entry.weight > 0,
  );

  if (validEntries.length === 0) return 57;

  validEntries.sort((a, b) => a.date.localeCompare(b.date));

  return validEntries[validEntries.length - 1].weight;
}

function HomeScreen() {
  const router = useRouter();

  // Weekly summary, streak, coach insights and the daily stack all come from
  // one shared report that reloads whenever this tab comes into focus.
  const { data: fitness, report } = useFitnessData();

  const [today, setToday] = useState<DayName>(getTodayName());

  const [plan, setPlan] = useState<DayPlan>(DEFAULT_PLAN);
  const [planLoaded, setPlanLoaded] = useState(false);

  const [nutrition, setNutrition] =
    useState<NutritionTotals>(EMPTY_TOTALS);
  const [nutritionLoaded, setNutritionLoaded] = useState(false);

  const [targets, setTargets] =
    useState<NutritionTargets>(DEFAULT_TARGETS);

  const [targetWeight, setTargetWeight] = useState(70);
  const [profileName, setProfileName] = useState('');

  const [waterAmount, setWaterAmount] = useState(0);
  const [waterGoal, setWaterGoal] = useState(3000);

  const [currentWeight, setCurrentWeight] = useState(57);
  const [weightLoaded, setWeightLoaded] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      const loadDashboard = async () => {
        setToday(getTodayName());

        try {
          const [
            savedPlan,
            savedFoodEntries,
            savedWeightEntries,
            savedProfile,
          ] = await Promise.all([
            AsyncStorage.getItem(PLAN_STORAGE_KEY),
            AsyncStorage.getItem(FOOD_STORAGE_KEY),
            AsyncStorage.getItem(WEIGHT_STORAGE_KEY),
            AsyncStorage.getItem(PROFILE_STORAGE_KEY),
          ]);

          if (!active) return;

          // Load profile
          try {
            if (savedProfile) {
              const parsedProfile = JSON.parse(savedProfile) as UserProfile;

              const readTarget = (value: unknown, fallback: number) => {
                const parsed = Number(value);
                return Number.isFinite(parsed) && parsed > 0
                  ? parsed
                  : fallback;
              };

              setTargets({
                calories: readTarget(
                  parsedProfile.calories,
                  DEFAULT_TARGETS.calories,
                ),
                protein: readTarget(
                  parsedProfile.protein,
                  DEFAULT_TARGETS.protein,
                ),
                carbs: readTarget(
                  parsedProfile.carbs,
                  DEFAULT_TARGETS.carbs,
                ),
                fats: readTarget(
                  parsedProfile.fats,
                  DEFAULT_TARGETS.fats,
                ),
              });

              setTargetWeight(readTarget(parsedProfile.targetWeight, 70));
              setCurrentWeight(readTarget(parsedProfile.currentWeight, 57));

              setProfileName(
                typeof parsedProfile.name === 'string'
                  ? parsedProfile.name.trim()
                  : '',
              );
            } else {
              setTargets(DEFAULT_TARGETS);
              setTargetWeight(70);
              setProfileName('');
              setCurrentWeight(57);
            }
          } catch (error) {
            console.warn('Could not load profile targets:', error);
            setTargets(DEFAULT_TARGETS);
            setTargetWeight(70);
            setProfileName('');
          }

          // Load workout plan
          try {
            if (savedPlan) {
              const parsed = JSON.parse(savedPlan) as Partial<DayPlan>;
              const merged: DayPlan = { ...DEFAULT_PLAN };

              (Object.keys(DEFAULT_PLAN) as DayName[]).forEach((day) => {
                if (Array.isArray(parsed[day])) {
                  merged[day] = parsed[day]!.filter(
                    (group): group is string =>
                      typeof group === 'string',
                  );
                }
              });

              setPlan(merged);
            } else {
              setPlan(DEFAULT_PLAN);
            }
          } catch (error) {
            console.warn('Could not load workout plan:', error);
            setPlan(DEFAULT_PLAN);
          }

          // Load today's nutrition
          try {
            if (savedFoodEntries) {
              const parsed: unknown = JSON.parse(savedFoodEntries);

              if (Array.isArray(parsed)) {
                const entries = (parsed as FoodEntry[]).filter(
                  (entry) =>
                    entry &&
                    typeof entry === 'object' &&
                    entry.date === getLocalDate(),
                );

                setNutrition(calculateTotals(entries));
              } else {
                setNutrition(EMPTY_TOTALS);
              }
            } else {
              setNutrition(EMPTY_TOTALS);
            }
          } catch (error) {
            console.warn('Could not load nutrition:', error);
            setNutrition(EMPTY_TOTALS);
          }

          // Load latest weight
          try {
            if (savedWeightEntries) {
              const parsedWeights: unknown = JSON.parse(savedWeightEntries);
              setCurrentWeight(getLatestWeight(parsedWeights));
            } else {
              let profileWeight = 57;

              try {
                if (savedProfile) {
                  const parsedProfile = JSON.parse(savedProfile) as UserProfile;
                  const value = Number(parsedProfile.currentWeight);

                  if (Number.isFinite(value) && value > 0) {
                    profileWeight = value;
                  }
                }
              } catch {
                // Keep default weight.
              }

              setCurrentWeight(profileWeight);
            }
          } catch (error) {
            console.warn('Could not load weight history:', error);

            let profileWeight = 57;

            try {
              if (savedProfile) {
                const parsedProfile = JSON.parse(savedProfile) as UserProfile;
                const value = Number(parsedProfile.currentWeight);

                if (Number.isFinite(value) && value > 0) {
                  profileWeight = value;
                }
              }
            } catch {
              // Keep default weight.
            }

            setCurrentWeight(profileWeight);
          }

          setPlanLoaded(true);
          setNutritionLoaded(true);
          setWeightLoaded(true);
        } catch (error) {
          console.warn('Could not load FitTrack AI dashboard:', error);

          if (active) {
            setPlan(DEFAULT_PLAN);
            setNutrition(EMPTY_TOTALS);
            setCurrentWeight(57);

            setPlanLoaded(true);
            setNutritionLoaded(true);
            setWeightLoaded(true);
          }
        }
      };

      void loadDashboard();

      return () => {
        active = false;
      };
    }, []),
  );

  // Water tracker
  useFocusEffect(
    useCallback(() => {
      let active = true;

      const loadWater = async () => {
        try {
          const saved = await AsyncStorage.getItem(WATER_STORAGE_KEY);

          if (!active) return;

          if (saved) {
            const parsed = JSON.parse(saved) as {
              date?: string;
              amount?: number;
              goal?: number;
            };

            const savedGoal =
              Number.isFinite(parsed.goal) && Number(parsed.goal) > 0
                ? Number(parsed.goal)
                : 3000;

            if (parsed.date === getLocalDate()) {
              setWaterAmount(
                Number.isFinite(parsed.amount)
                  ? Math.max(0, Number(parsed.amount))
                  : 0,
              );
              setWaterGoal(savedGoal);
            } else {
              setWaterAmount(0);
              setWaterGoal(savedGoal);

              await AsyncStorage.setItem(
                WATER_STORAGE_KEY,
                JSON.stringify({
                  date: getLocalDate(),
                  amount: 0,
                  goal: savedGoal,
                }),
              );
            }
          } else {
            setWaterAmount(0);
            setWaterGoal(3000);
          }
        } catch (error) {
          console.warn('Could not load water tracker:', error);
        }
      };

      void loadWater();

      return () => {
        active = false;
      };
    }, []),
  );

  const saveWater = async (amount: number, goal: number) => {
    const safeAmount = Math.max(0, amount);
    const safeGoal = Math.max(500, Math.min(10000, goal));

    setWaterAmount(safeAmount);
    setWaterGoal(safeGoal);

    try {
      await AsyncStorage.setItem(
        WATER_STORAGE_KEY,
        JSON.stringify({
          date: getLocalDate(),
          amount: safeAmount,
          goal: safeGoal,
        }),
      );

      // Also remember it per day, so the weekly hydration view has history.
      void recordWaterDay(getLocalDate(), safeAmount, safeGoal);
    } catch (error) {
      console.warn('Could not save water tracker:', error);
    }
  };

  const workoutTitle = formatWorkoutTitle(plan[today] ?? []);

  const calories = Math.round(nutrition.calories);
  const protein = Math.round(nutrition.protein);
  const carbs = Math.round(nutrition.carbs);
  const fats = Math.round(nutrition.fats);

  const handleStartWorkout = () => {
    router.navigate('/workout');
  };

  const handleOpenProgress = () => {
    router.navigate('/progress');
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.brand}>FITTRACK AI</Text>

          <Text style={styles.greeting}>
            {profileName
              ? `Let's get stronger, ${profileName} 💪`
              : "Let's get stronger 💪"}
          </Text>
        </View>

        {/* Profile avatar is the shared top-right button (see ProfileButton). */}
        <View style={styles.avatarSpacer} />
      </View>

      <QuickActions />

      {/* This week */}
      {report ? (
        <>
          <Text style={styles.sectionTitle}>This Week 🔥</Text>
          <WeekCard report={report} />
        </>
      ) : null}

      {/* Nutrition overview */}
      <Text style={styles.sectionTitle}>Today's Overview</Text>

      <GlassCard style={styles.glassCard}>
        <Text style={styles.cardTitle}>Daily Calories</Text>

        <Text style={styles.bigNumber}>
          {nutritionLoaded ? calories.toLocaleString('en-IN') : '...'}
          <Text style={styles.muted}>
            {' '}/ {targets.calories.toLocaleString('en-IN')} kcal
          </Text>
        </Text>

        <View style={styles.progressBackground}>
          <View
            style={[
              styles.progressFill,
              {
                width: progressWidth(
                  nutrition.calories,
                  targets.calories,
                ),
              },
            ]}
          />
        </View>

        <Text style={styles.smallText}>
          {nutritionLoaded
            ? calories >= targets.calories
              ? 'Daily calorie target reached! Keep tracking your meals.'
              : `${Math.max(
                  0,
                  targets.calories - calories,
                ).toLocaleString('en-IN')} kcal remaining to reach your daily target.`
            : 'Loading your nutrition...'}
        </Text>
      </GlassCard>

      {/* Macronutrients */}
      <View style={styles.macroRow}>
        {[
          {
            label: 'PROTEIN',
            value: protein,
            target: targets.protein,
            loaded: nutritionLoaded,
            progress: nutrition.protein,
          },
          {
            label: 'CARBS',
            value: carbs,
            target: targets.carbs,
            loaded: nutritionLoaded,
            progress: nutrition.carbs,
          },
          {
            label: 'FATS',
            value: fats,
            target: targets.fats,
            loaded: nutritionLoaded,
            progress: nutrition.fats,
          },
        ].map((macro) => (
          <GlassCard key={macro.label} style={styles.glassMacroCard}>
            <Text style={styles.macroLabel}>{macro.label}</Text>

            <Text style={styles.macroValue}>
              {macro.loaded ? `${macro.value} g` : '...'}
            </Text>

            <Text style={styles.muted}>of {macro.target} g</Text>

            <View style={styles.miniProgressBackground}>
              <View
                style={[
                  styles.miniProgressFill,
                  {
                    width: progressWidth(macro.progress, macro.target),
                  },
                ]}
              />
            </View>
          </GlassCard>
        ))}
      </View>

      {/* Water tracker */}
      <Text style={styles.sectionTitle}>Steps 👟</Text>

      <StepsCard />

      <Text style={styles.sectionTitle}>Daily Water 💧</Text>

      <GlassCard style={styles.glassCard}>
        <Text style={styles.cardTitle}>Water intake</Text>

        <Text style={styles.bigNumber}>
          {(waterAmount / 1000).toFixed(2)} L
          <Text style={styles.muted}>
            {' '}/ {(waterGoal / 1000).toFixed(2)} L
          </Text>
        </Text>

        <View style={styles.progressBackground}>
          <View
            style={[
              styles.progressFill,
              {
                width: progressWidth(waterAmount, waterGoal),
              },
            ]}
          />
        </View>

        <Text style={styles.smallText}>
          {waterAmount >= waterGoal
            ? 'Daily water goal reached! 💧'
            : `${((waterGoal - waterAmount) / 1000).toFixed(2)} L remaining today.`}
        </Text>

        <View style={styles.waterButtonRow}>
          {[250, 500, 750].map((ml) => (
            <Pressable
              key={ml}
              style={({ pressed }) => [
                styles.waterButton,
                pressed && styles.buttonPressed,
              ]}
              onPress={() => void saveWater(waterAmount + ml, waterGoal)}
            >
              <Text style={styles.waterButtonText}>+{ml} ml</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.waterGoalRow}>
          <Text style={styles.smallText}>Daily goal</Text>

          <View style={styles.waterGoalControls}>
            <Pressable
              accessibilityLabel="Decrease water goal"
              style={styles.goalAdjustButton}
              onPress={() =>
                void saveWater(waterAmount, Math.max(500, waterGoal - 250))
              }
            >
              <Text style={styles.waterButtonText}>−</Text>
            </Pressable>

            <Text style={styles.waterGoalText}>
              {(waterGoal / 1000).toFixed(2)} L
            </Text>

            <Pressable
              accessibilityLabel="Increase water goal"
              style={styles.goalAdjustButton}
              onPress={() =>
                void saveWater(waterAmount, Math.min(10000, waterGoal + 250))
              }
            >
              <Text style={styles.waterButtonText}>+</Text>
            </Pressable>
          </View>
        </View>

        {waterAmount > 0 && (
          <Pressable onPress={() => void saveWater(0, waterGoal)}>
            <Text style={styles.resetWaterText}>Reset today's water</Text>
          </Pressable>
        )}
      </GlassCard>

      {/* Supplements and habits */}
      {fitness ? (
        <>
          <Text style={styles.sectionTitle}>Daily Stack 💊</Text>
          <DailyStackCard initial={fitness.habits} />
        </>
      ) : null}

      {/* Today's workout */}
      <Text style={styles.sectionTitle}>
        Today's Workout · {today}
      </Text>

      <GlassCard style={styles.glassCard}>
        <Text style={styles.workoutTag}>
          {planLoaded ? 'YOUR TRAINING PLAN' : 'LOADING YOUR PLAN…'}
        </Text>

        <Text style={styles.workoutTitle}>{workoutTitle}</Text>

        <Text style={styles.smallText}>
          {today === 'Sunday'
            ? 'Take a rest day and recover for the week ahead.'
            : 'Build strength, one workout at a time.'}
        </Text>

        <GlassButton
          title={today === 'Sunday' ? 'Open Workout Plan →' : 'Start Workout →'}
          onPress={handleStartWorkout}
          style={styles.primaryButton}
          textStyle={styles.primaryButtonText}
        />
      </GlassCard>

      {/* Coach insights */}
      {report && report.insights.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>Coach 🧠</Text>
          <CoachCard insights={report.insights} />
        </>
      ) : null}

      {/* Body weight */}
      <Text style={styles.sectionTitle}>Your Goal</Text>

      <Pressable
        onPress={handleOpenProgress}
        accessibilityRole="button"
        accessibilityLabel="Open weight progress"
        style={({ pressed }) => pressed && styles.weightCardPressed}
      >
        <GlassCard style={styles.glassCard}>
          <Text style={styles.cardTitle}>Body Weight</Text>

          <Text style={styles.bigNumber}>
            {weightLoaded ? `${currentWeight.toFixed(1)} kg` : 'Loading...'}
          </Text>

          <Text style={styles.smallText}>
            Your target is {targetWeight.toFixed(1)} kg. Tap here to log your
            weight and track your progress.
          </Text>

          <View style={styles.weightFooter}>
            <Text style={styles.weightLink}>
              View Weight Progress →
            </Text>
          </View>
        </GlassCard>
      </Pressable>

      {/* Footer */}
      <Text style={styles.footer}>
        YOUR FITNESS JOURNEY STARTS HERE.
      </Text>
    </ScrollView>
  );
}

const styles = themedStyles(() => ({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },

  content: {
    paddingHorizontal: 20,
    paddingTop: 64,
    paddingBottom: 260,
  },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 32,
  },

  headerText: {
    flex: 1,
    paddingRight: 12,
  },

  brand: {
    color: palette.accent,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 3,
  },

  greeting: {
    color: '#FFFFFF',
    fontSize: 25,
    fontWeight: '800',
    marginTop: 8,
  },

  avatarSpacer: {
    width: 46,
    height: 46,
  },

  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: glass.tint,
    borderWidth: 1,
    borderColor: palette.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },

  avatarText: {
    color: palette.accent,
    fontSize: 20,
    fontWeight: '800',
  },

  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '800',
    marginBottom: 14,
    marginTop: 16,
  },

  glassCard: {
    marginBottom: 16,
    borderRadius: 24,
  },

  cardTitle: {
    color: '#C3C7D1',
    fontSize: 14,
    fontWeight: '600',
  },

  bigNumber: {
    color: '#FFFFFF',
    fontSize: 27,
    fontWeight: '800',
    marginTop: 12,
    marginBottom: 14,
  },

  muted: {
    color: '#858B99',
    fontSize: 12,
    fontWeight: '500',
  },

  progressBackground: {
    height: 7,
    backgroundColor: glass.track,
    borderRadius: 8,
    overflow: 'hidden',
  },

  progressFill: {
    height: 7,
    backgroundColor: palette.accent,
    borderRadius: 8,
  },

  smallText: {
    color: '#858B99',
    fontSize: 12,
    lineHeight: 19,
    marginTop: 12,
  },

  macroRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 4,
  },

  glassMacroCard: {
    flex: 1,
    borderRadius: 18,
    marginBottom: 16,
  },

  macroLabel: {
    color: '#858B99',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },

  macroValue: {
    color: palette.accent,
    fontSize: 19,
    fontWeight: '800',
    marginTop: 10,
  },

  miniProgressBackground: {
    height: 4,
    backgroundColor: glass.track,
    borderRadius: 5,
    overflow: 'hidden',
    marginTop: 10,
  },

  miniProgressFill: {
    height: 4,
    backgroundColor: palette.accent,
    borderRadius: 5,
  },

  waterButtonRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
  },

  waterButton: {
    flex: 1,
    backgroundColor: palette.alpha(0.10),
    borderColor: palette.alpha(0.55),
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },

  waterButtonText: {
    color: palette.accent,
    fontSize: 13,
    fontWeight: '800',
  },

  buttonPressed: {
    opacity: 0.65,
    transform: [{ scale: 0.97 }],
  },

  waterGoalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
  },

  waterGoalControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },

  goalAdjustButton: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: glass.edge,
    alignItems: 'center',
    justifyContent: 'center',
  },

  waterGoalText: {
    color: '#FFFFFF',
    fontWeight: '800',
    minWidth: 48,
    textAlign: 'center',
  },

  resetWaterText: {
    color: '#F87171',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 14,
  },

  workoutTag: {
    color: palette.accent,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2,
  },

  workoutTitle: {
    color: '#FFFFFF',
    fontSize: 23,
    fontWeight: '800',
    marginTop: 10,
  },

  primaryButton: {
    marginTop: 20,
    minHeight: 50,
  },

  primaryButtonText: {
    color: palette.accent,
  },

  weightCardPressed: {
    opacity: 0.75,
  },

  weightFooter: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.10)',
    marginTop: 16,
    paddingTop: 14,
  },

  weightLink: {
    color: palette.accent,
    fontSize: 13,
    fontWeight: '800',
  },

  footer: {
    color: '#606675',
    fontSize: 10,
    letterSpacing: 2,
    textAlign: 'center',
    marginTop: 18,
  },
}));

export default function HomeScreenGated() {
  return (
    <FocusGate>
      <HomeScreen />
    </FocusGate>
  );
}
