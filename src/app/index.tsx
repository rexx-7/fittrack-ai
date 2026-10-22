import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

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
  if (groups.length === 0) {
    return 'Rest Day';
  }

  return groups.join(' + ');
}

function calculateTotals(entries: FoodEntry[]): NutritionTotals {
  return entries.reduce(
    (totals, entry) => {
      const quantity = Number(entry.quantity) || 0;

      return {
        calories:
          totals.calories + (Number(entry.calories) || 0) * quantity,
        protein:
          totals.protein + (Number(entry.protein) || 0) * quantity,
        carbs:
          totals.carbs + (Number(entry.carbs) || 0) * quantity,
        fats:
          totals.fats + (Number(entry.fats) || 0) * quantity,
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
  if (!Array.isArray(entries)) {
    return 57;
  }

  const validEntries = entries.filter(
    (entry): entry is WeightEntry =>
      entry !== null &&
      typeof entry === 'object' &&
      typeof entry.date === 'string' &&
      typeof entry.weight === 'number' &&
      Number.isFinite(entry.weight) &&
      entry.weight > 0,
  );

  if (validEntries.length === 0) {
    return 57;
  }

  validEntries.sort((a, b) => a.date.localeCompare(b.date));

  return validEntries[validEntries.length - 1].weight;
}

export default function HomeScreen() {
  const router = useRouter();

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

          if (!active) {
            return;
          }

          // Load saved profile targets, falling back to defaults if needed.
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
                calories: readTarget(parsedProfile.calories, DEFAULT_TARGETS.calories),
                protein: readTarget(parsedProfile.protein, DEFAULT_TARGETS.protein),
                carbs: readTarget(parsedProfile.carbs, DEFAULT_TARGETS.carbs),
                fats: readTarget(parsedProfile.fats, DEFAULT_TARGETS.fats),
              });
              setTargetWeight(readTarget(parsedProfile.targetWeight, 70));
              // Keep the profile's current weight as the fallback when no
              // weight has been logged on the Progress screen yet.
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

          // Load the saved weekly workout plan.
          try {
            if (savedPlan) {
              const parsed = JSON.parse(
                savedPlan,
              ) as Partial<DayPlan>;

              const merged: DayPlan = { ...DEFAULT_PLAN };

              (Object.keys(DEFAULT_PLAN) as DayName[]).forEach(
                (day) => {
                  if (Array.isArray(parsed[day])) {
                    merged[day] = parsed[day]!.filter(
                      (group): group is string =>
                        typeof group === 'string',
                    );
                  }
                },
              );

              setPlan(merged);
            } else {
              setPlan(DEFAULT_PLAN);
            }
          } catch (error) {
            console.warn('Could not load workout plan:', error);
            setPlan(DEFAULT_PLAN);
          }

          // Load today's nutrition entries.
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

          // Load the latest weight saved on the Progress screen.
          try {
            if (savedWeightEntries) {
              const parsedWeights: unknown = JSON.parse(
                savedWeightEntries,
              );

              setCurrentWeight(getLatestWeight(parsedWeights));
            } else {
              // No Progress history yet: use the current weight from Profile.
              let profileWeight = 57;
              try {
                if (savedProfile) {
                  const parsedProfile = JSON.parse(savedProfile) as UserProfile;
                  const value = Number(parsedProfile.currentWeight);
                  if (Number.isFinite(value) && value > 0) profileWeight = value;
                }
              } catch {
                // Keep the default if profile data is invalid.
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
                if (Number.isFinite(value) && value > 0) profileWeight = value;
              }
            } catch {
              // Keep the default if profile data is invalid.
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

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const loadWater = async () => {
        try {
          const saved = await AsyncStorage.getItem(WATER_STORAGE_KEY);
          if (!active) return;
          if (saved) {
            const parsed = JSON.parse(saved) as { date?: string; amount?: number; goal?: number };
            if (parsed.date === getLocalDate()) {
              setWaterAmount(Number.isFinite(parsed.amount) ? Math.max(0, Number(parsed.amount)) : 0);
              setWaterGoal(Number.isFinite(parsed.goal) && Number(parsed.goal) > 0 ? Number(parsed.goal) : 3000);
            } else {
              setWaterAmount(0);
              setWaterGoal(Number.isFinite(parsed.goal) && Number(parsed.goal) > 0 ? Number(parsed.goal) : 3000);
              await AsyncStorage.setItem(WATER_STORAGE_KEY, JSON.stringify({ date: getLocalDate(), amount: 0, goal: Number(parsed.goal) > 0 ? Number(parsed.goal) : 3000 }));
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
      return () => { active = false; };
    }, []),
  );

  const saveWater = async (amount: number, goal: number) => {
    setWaterAmount(amount);
    setWaterGoal(goal);
    try {
      await AsyncStorage.setItem(WATER_STORAGE_KEY, JSON.stringify({ date: getLocalDate(), amount, goal }));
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
    >
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>FITTRACK AI</Text>
          <Text style={styles.greeting}>
            {profileName ? `Let's get stronger, ${profileName} 💪` : 'Let\'s get stronger 💪'}
          </Text>
        </View>

        <View style={styles.avatar}>
          <Text style={styles.avatarText}>F</Text>
        </View>
      </View>

      {/* Nutrition overview */}
      <Text style={styles.sectionTitle}>
        Today's Overview
      </Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>
          Daily Calories
        </Text>

        <Text style={styles.bigNumber}>
          {nutritionLoaded
            ? calories.toLocaleString('en-IN')
            : '...'}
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
      </View>

      {/* Macronutrients */}
      <View style={styles.macroRow}>
        <View style={styles.macroCard}>
          <Text style={styles.macroLabel}>
            PROTEIN
          </Text>

          <Text style={styles.macroValue}>
            {nutritionLoaded ? `${protein} g` : '...'}
          </Text>

          <Text style={styles.muted}>
            of {targets.protein} g
          </Text>

          <View style={styles.miniProgressBackground}>
            <View
              style={[
                styles.miniProgressFill,
                {
                  width: progressWidth(
                    nutrition.protein,
                    targets.protein,
                  ),
                },
              ]}
            />
          </View>
        </View>

        <View style={styles.macroCard}>
          <Text style={styles.macroLabel}>
            CARBS
          </Text>

          <Text style={styles.macroValue}>
            {nutritionLoaded ? `${carbs} g` : '...'}
          </Text>

          <Text style={styles.muted}>
            of {targets.carbs} g
          </Text>

          <View style={styles.miniProgressBackground}>
            <View
              style={[
                styles.miniProgressFill,
                {
                  width: progressWidth(
                    nutrition.carbs,
                    targets.carbs,
                  ),
                },
              ]}
            />
          </View>
        </View>

        <View style={styles.macroCard}>
          <Text style={styles.macroLabel}>
            FATS
          </Text>

          <Text style={styles.macroValue}>
            {nutritionLoaded ? `${fats} g` : '...'}
          </Text>

          <Text style={styles.muted}>
            of {targets.fats} g
          </Text>

          <View style={styles.miniProgressBackground}>
            <View
              style={[
                styles.miniProgressFill,
                {
                  width: progressWidth(
                    nutrition.fats,
                    targets.fats,
                  ),
                },
              ]}
            />
          </View>
        </View>
      </View>

      {/* Daily water tracker */}
      <Text style={styles.sectionTitle}>Daily Water 💧</Text>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Water intake</Text>
        <Text style={styles.bigNumber}>
          {(waterAmount / 1000).toFixed(2)} L
          <Text style={styles.muted}> {' '}/ {(waterGoal / 1000).toFixed(2)} L</Text>
        </Text>
        <View style={styles.progressBackground}>
          <View style={[styles.progressFill, { width: progressWidth(waterAmount, waterGoal) }]} />
        </View>
        <Text style={styles.smallText}>
          {waterAmount >= waterGoal ? 'Daily water goal reached! 💧' : `${((waterGoal - waterAmount) / 1000).toFixed(2)} L remaining today.`}
        </Text>
        <View style={styles.waterButtonRow}>
          {[250, 500, 750].map((ml) => (
            <Pressable key={ml} style={styles.waterButton} onPress={() => void saveWater(waterAmount + ml, waterGoal)}>
              <Text style={styles.waterButtonText}>+{ml} ml</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.waterGoalRow}>
          <Text style={styles.smallText}>Daily goal</Text>
          <View style={styles.waterGoalControls}>
            <Pressable accessibilityLabel="Decrease water goal" style={styles.goalAdjustButton} onPress={() => void saveWater(waterAmount, Math.max(500, waterGoal - 250))}>
              <Text style={styles.waterButtonText}>−</Text>
            </Pressable>
            <Text style={styles.waterGoalText}>{(waterGoal / 1000).toFixed(2)} L</Text>
            <Pressable accessibilityLabel="Increase water goal" style={styles.goalAdjustButton} onPress={() => void saveWater(waterAmount, Math.min(10000, waterGoal + 250))}>
              <Text style={styles.waterButtonText}>+</Text>
            </Pressable>
          </View>
        </View>
        {waterAmount > 0 ? <Pressable onPress={() => void saveWater(0, waterGoal)}><Text style={styles.resetWaterText}>Reset today's water</Text></Pressable> : null}
      </View>

      {/* Today's workout */}
      <Text style={styles.sectionTitle}>
        Today's Workout · {today}
      </Text>

      <View style={styles.card}>
        <Text style={styles.workoutTag}>
          {planLoaded
            ? 'YOUR TRAINING PLAN'
            : 'LOADING YOUR PLAN…'}
        </Text>

        <Text style={styles.workoutTitle}>
          {workoutTitle}
        </Text>

        <Text style={styles.smallText}>
          {today === 'Sunday'
            ? 'Take a rest day and recover for the week ahead.'
            : 'Build strength, one workout at a time.'}
        </Text>

        <Pressable
          style={({ pressed }) => [
            styles.primaryButton,
            pressed && styles.primaryButtonPressed,
          ]}
          onPress={handleStartWorkout}
          accessibilityRole="button"
          accessibilityLabel="Open today's workout"
        >
          <Text style={styles.buttonText}>
            {today === 'Sunday'
              ? 'Open Workout Plan →'
              : 'Start Workout →'}
          </Text>
        </Pressable>
      </View>

      {/* Body weight */}
      <Text style={styles.sectionTitle}>
        Your Goal
      </Text>

      <Pressable
        onPress={handleOpenProgress}
        accessibilityRole="button"
        accessibilityLabel="Open weight progress"
        style={({ pressed }) => [
          styles.card,
          pressed && styles.weightCardPressed,
        ]}
      >
        <Text style={styles.cardTitle}>
          Body Weight
        </Text>

        <Text style={styles.bigNumber}>
          {weightLoaded
            ? `${currentWeight.toFixed(1)} kg`
            : 'Loading...'}
        </Text>

        <Text style={styles.smallText}>
          Your target is {targetWeight.toFixed(1)} kg. Tap here to log your weight
          and track your progress.
        </Text>

        <View style={styles.weightFooter}>
          <Text style={styles.weightLink}>
            View Weight Progress →
          </Text>
        </View>
      </Pressable>

      {/* Footer */}
      <Text style={styles.footer}>
        YOUR FITNESS JOURNEY STARTS HERE.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B0D12',
  },

  content: {
  paddingHorizontal: 20,
  paddingTop: 64,
  paddingBottom: 110,
},

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 32,
  },

  brand: {
    color: '#A3E635',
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

  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#222B19',
    borderWidth: 1,
    borderColor: '#A3E635',
    alignItems: 'center',
    justifyContent: 'center',
  },

  avatarText: {
    color: '#A3E635',
    fontSize: 20,
    fontWeight: '800',
  },

  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 14,
    marginTop: 12,
  },

  card: {
    backgroundColor: '#171A22',
    borderRadius: 18,
    padding: 20,
    borderWidth: 1,
    borderColor: '#282C36',
    marginBottom: 16,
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
    backgroundColor: '#303440',
    borderRadius: 8,
    overflow: 'hidden',
  },

  progressFill: {
    height: 7,
    backgroundColor: '#A3E635',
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
    marginBottom: 16,
  },

  macroCard: {
    flex: 1,
    backgroundColor: '#171A22',
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#282C36',
    padding: 12,
  },

  macroLabel: {
    color: '#858B99',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },

  macroValue: {
    color: '#A3E635',
    fontSize: 19,
    fontWeight: '800',
    marginTop: 10,
  },

  miniProgressBackground: {
    height: 4,
    backgroundColor: '#303440',
    borderRadius: 5,
    overflow: 'hidden',
    marginTop: 10,
  },

  miniProgressFill: {
    height: 4,
    backgroundColor: '#A3E635',
    borderRadius: 5,
  },

  waterButtonRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
  },
  waterButton: {
    flex: 1,
    backgroundColor: '#222B19',
    borderColor: '#A3E635',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  waterButtonText: {
    color: '#A3E635',
    fontSize: 13,
    fontWeight: '800',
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
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: '#242833',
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
    color: '#A3E635',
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
    backgroundColor: '#A3E635',
    borderRadius: 12,
    padding: 15,
    alignItems: 'center',
    marginTop: 20,
  },

  primaryButtonPressed: {
    opacity: 0.8,
  },

  buttonText: {
    color: '#11150A',
    fontWeight: '800',
    fontSize: 15,
  },

  weightCardPressed: {
    opacity: 0.8,
    borderColor: '#A3E635',
  },

  weightFooter: {
    borderTopWidth: 1,
    borderTopColor: '#282C36',
    marginTop: 16,
    paddingTop: 14,
  },

  weightLink: {
    color: '#A3E635',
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
});