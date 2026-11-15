import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Pressable } from '../components/ui/Haptic';
import { glass } from '../constants/glassTheme';
import { InsightRow } from '../components/home/CoachCard';
import { FocusGate } from '../components/ui/FocusGate';
import { LineChart } from '../components/ui/charts';
import { Chip, Tile } from '../components/ui/kit';
import { palette, themedStyles } from '../constants/themes';
import { etaToTarget, movingAverage, normalizeWeights, weeklyRate } from '../lib/body';
import { parseProfile } from '../lib/data';
import { daysBetween, parseDateKey, shortDate, shortMonthYear } from '../lib/dates';
import { confirmAction, notify } from '../lib/dialogs';
import { KEYS } from '../lib/keys';
import { ROUTES } from '../lib/nav';
import { MusclesCard } from '../components/progress/MusclesCard';
import {
  EffortSection,
  LiftsSection,
  SectionHeading,
  StatsOverview,
  StrengthLevels,
} from '../components/progress/StatsSections';
import { useFitnessData } from '../hooks/use-fitness-data';

type WeightEntry = {
  id: string;
  date: string;
  weight: number;
};

const STORAGE_KEY = '@fittrack_ai_weight_history_v1';

type TrendRange = '30D' | '90D' | 'All';
const RANGE_DAYS: Record<TrendRange, number> = { '30D': 30, '90D': 90, All: Infinity };

/** Coach insight ids that are about body weight. */
const WEIGHT_INSIGHT_IDS = [
  'gain-flat', 'gain-good', 'gain-fast',
  'loss-flat', 'loss-good', 'loss-fast',
  'maintain-good', 'weigh-in', 'first-weigh-in',
];

function getLocalDate(): string {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function formatDate(dateString: string): string {
  const [year, month, day] = dateString.split('-');
  return `${day}/${month}/${year}`;
}

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Weigh-ins as dots, the 7-day average as the bold line (it filters out water
 * and food swings, so it shows the real direction), and your goal as a dashed line.
 */
function WeightTrend({
  entries,
  targetWeight,
  range,
}: {
  entries: WeightEntry[];
  targetWeight: number;
  range: TrendRange;
}) {
  const points = useMemo(() => normalizeWeights(entries), [entries]);

  const visible = useMemo(() => {
    const today = new Date();
    return points.filter(
      (p) => daysBetween(parseDateKey(p.date), today) <= RANGE_DAYS[range],
    );
  }, [points, range]);

  if (visible.length < 2) {
    return (
      <View style={styles.emptyChart}>
        <Text style={styles.emptyChartTitle}>
          {points.length < 2 ? 'Your chart is getting started' : 'Not enough entries in this range'}
        </Text>
        <Text style={styles.description}>
          {points.length < 2
            ? 'Log your weight on at least two different days to see your trend here.'
            : 'Try a longer range, or log a few more weigh-ins.'}
        </Text>
      </View>
    );
  }

  // A goal far away would squash the trend flat at the bottom of the chart, so
  // the goal line only appears once it is within reach of the data shown.
  const values = visible.map((p) => p.weight);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo;
  const gap = targetWeight > hi ? targetWeight - hi : targetWeight < lo ? lo - targetWeight : 0;
  const showGoal = gap <= Math.max(1.5, span * 1.5);

  // The average is worked out on ALL points, then trimmed, so the start of the
  // visible range isn't distorted by missing history.
  const average = movingAverage(points, 7).slice(points.length - visible.length);
  const origin = parseDateKey(visible[0].date);
  const xs = visible.map((p) => daysBetween(origin, parseDateKey(p.date)));

  return (
    <View>
      <LineChart
        height={190}
        xValues={xs}
        target={showGoal ? targetWeight : undefined}
        unit=" kg"
        startLabel={shortDate(visible[0].date)}
        endLabel={shortDate(visible[visible.length - 1].date)}
        series={[
          { values: visible.map((p) => p.weight), color: palette.alpha(0.55), dots: true, strokeWidth: 1.5 },
          { values: average, color: palette.accent, strokeWidth: 3 },
        ]}
      />

      <View style={styles.legend}>
        <Text style={styles.legendItem}>● Weigh-in</Text>
        <Text style={[styles.legendItem, { color: palette.accent }]}>━ 7-day average</Text>
        {showGoal ? (
          <Text style={[styles.legendItem, { color: '#F87171' }]}>┄ Goal</Text>
        ) : (
          <Text style={styles.legendItem}>Goal: {targetWeight.toFixed(1)} kg</Text>
        )}
      </View>
    </View>
  );
}

function ProgressScreen() {
  const router = useRouter();
  const { data, report } = useFitnessData();
  const [entries, setEntries] = useState<WeightEntry[]>([]);
  const [weightInput, setWeightInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [range, setRange] = useState<TrendRange>('90D');
  // From the profile, so the goal here always matches the rest of the app.
  const [targetWeight, setTargetWeight] = useState(70);
  const [profileWeight, setProfileWeight] = useState(57);

  const loadEntries = useCallback(async () => {
    try {
      const profileRaw = await AsyncStorage.getItem(KEYS.profile);
      const profile = parseProfile(profileRaw ? JSON.parse(profileRaw) : null);
      setTargetWeight(profile.targetWeight);
      setProfileWeight(profile.currentWeight);

      const saved = await AsyncStorage.getItem(STORAGE_KEY);

      if (saved) {
        const parsed: unknown = JSON.parse(saved);

        if (Array.isArray(parsed)) {
          const validEntries = parsed.filter(
            (entry): entry is WeightEntry =>
              entry !== null &&
              typeof entry === 'object' &&
              typeof entry.id === 'string' &&
              typeof entry.date === 'string' &&
              typeof entry.weight === 'number' &&
              Number.isFinite(entry.weight),
          );

          validEntries.sort((a, b) => a.date.localeCompare(b.date));
          setEntries(validEntries);
        } else {
          setEntries([]);
        }
      } else {
        setEntries([]);
      }
    } catch (error) {
      console.warn('Could not load weight history:', error);
      notify('Unable to load', 'Your weight history could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadEntries();
    }, [loadEntries]),
  );

  const latestEntry = entries.length > 0 ? entries[entries.length - 1] : null;
  const currentWeight = latestEntry?.weight ?? profileWeight;

  // "Starting" is your first weigh-in (or the profile weight before any exist).
  const startingWeight = entries.length > 0 ? entries[0].weight : profileWeight;
  const totalToChange = targetWeight - startingWeight;
  const remaining = Math.abs(targetWeight - currentWeight);

  // Works for gaining AND losing: reached once you've passed the target in the
  // direction you set out in.
  const reached =
    remaining < 0.05 ||
    (totalToChange > 0 && currentWeight >= targetWeight) ||
    (totalToChange < 0 && currentWeight <= targetWeight);

  const goalProgress =
    Math.abs(totalToChange) < 0.01
      ? 100
      : Math.min(100, Math.max(0, ((currentWeight - startingWeight) / totalToChange) * 100));

  const trendPoints = useMemo(() => normalizeWeights(entries), [entries]);
  const ratePerWeek = useMemo(
    () => (trendPoints.length >= 3 ? weeklyRate(trendPoints, new Date()) : null),
    [trendPoints],
  );
  const eta = useMemo(
    () => etaToTarget(currentWeight, targetWeight, ratePerWeek, new Date()),
    [currentWeight, targetWeight, ratePerWeek],
  );
  const changeSinceStart = entries.length > 1 ? currentWeight - startingWeight : null;
  const weightInsight = report?.insights.find((i) => WEIGHT_INSIGHT_IDS.includes(i.id));

  const sortedHistory = useMemo(
    () => [...entries].reverse(),
    [entries],
  );

  const saveWeight = async () => {
    const parsedWeight = Number(weightInput.trim());

    if (
      !weightInput.trim() ||
      !Number.isFinite(parsedWeight) ||
      parsedWeight < 20 ||
      parsedWeight > 300
    ) {
      notify(
        'Enter a valid weight',
        'Please enter a weight between 20 and 300 kg.',
      );
      return;
    }

    setSaving(true);

    try {
      const today = getLocalDate();

      // Keep only one entry per day; saving again updates today's weight.
      const updatedEntries = entries.filter((entry) => entry.date !== today);

      updatedEntries.push({
        id: makeId(),
        date: today,
        weight: parsedWeight,
      });

      updatedEntries.sort((a, b) => a.date.localeCompare(b.date));

      await AsyncStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(updatedEntries),
      );

      setEntries(updatedEntries);
      setWeightInput('');

      notify('Weight saved', `${parsedWeight.toFixed(1)} kg recorded.`);
    } catch (error) {
      console.warn('Could not save weight:', error);
      notify('Unable to save', 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const deleteEntry = (entry: WeightEntry) => {
    confirmAction(
      'Delete weight entry?',
      `Remove the ${entry.weight.toFixed(1)} kg entry from ${formatDate(entry.date)}?`,
      'Delete',
      () => {
        void (async () => {
          try {
            const updatedEntries = entries.filter((item) => item.id !== entry.id);

            await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updatedEntries));

            setEntries(updatedEntries);
          } catch (error) {
            console.warn('Could not delete weight:', error);
            notify('Unable to delete', 'Please try again.');
          }
        })();
      },
    );
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.heading}>Stats</Text>
      <Text style={styles.subtitle}>Progress & history</Text>

      {data ? <StatsOverview workouts={data.workouts} weights={data.weights} /> : null}

      <SectionHeading title="Body" />

      <View style={styles.card}>
        <Text style={styles.cardTitle}>CURRENT WEIGHT</Text>

        <Text style={styles.weightValue}>
          {currentWeight.toFixed(1)}{' '}
          <Text style={styles.unit}>kg</Text>
        </Text>

        <View style={styles.goalRow}>
          <Text style={styles.description}>Starting: {startingWeight.toFixed(1)} kg</Text>
          <Text style={styles.description}>Goal: {targetWeight.toFixed(1)} kg</Text>
        </View>

        <View style={styles.progressBackground}>
          <View
            style={[styles.progressFill, { width: `${goalProgress}%` }]}
          />
        </View>

        <Text style={styles.goalText}>
          {reached
            ? '🎉 You have reached your target weight!'
            : `${remaining.toFixed(1)} kg to go to reach your goal`}
        </Text>

        <View style={styles.statRow}>
          <Tile
            compact
            value={changeSinceStart !== null ? `${changeSinceStart >= 0 ? '+' : '-'}${Math.abs(changeSinceStart).toFixed(1)}` : '–'}
            label="kg since start"
          />
          <Tile
            compact
            value={ratePerWeek !== null ? `${ratePerWeek >= 0 ? '+' : '-'}${Math.abs(ratePerWeek).toFixed(2)}` : '–'}
            label="kg per week"
          />
          <Tile
            compact
            value={eta ? (eta.reached ? 'Now 🎉' : shortMonthYear(eta.date)) : '–'}
            label="goal date"
          />
        </View>
        {ratePerWeek === null && entries.length > 0 ? (
          <Text style={styles.description}>
            Weekly pace and goal date appear after 3 weigh-ins spread over at least a week.
          </Text>
        ) : null}

        {latestEntry ? (
          <Text style={styles.description}>
            Latest entry: {formatDate(latestEntry.date)}
          </Text>
        ) : (
          <Text style={styles.description}>
            This is your starting reference. Record your first weight below.
          </Text>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>LOG YOUR WEIGHT</Text>
        <Text style={styles.description}>
          Weigh yourself under similar conditions, preferably in the morning
          after using the bathroom.
        </Text>

        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={weightInput}
            onChangeText={setWeightInput}
            placeholder="e.g. 57.5"
            placeholderTextColor="#777D8A"
            keyboardType="decimal-pad"
            returnKeyType="done"
            accessibilityLabel="Weight in kilograms"
          />
          <Text style={styles.inputUnit}>kg</Text>
        </View>

        <Pressable
          onPress={saveWeight}
          disabled={saving}
          style={({ pressed }) => [
            styles.primaryButton,
            pressed && styles.pressedButton,
            saving && styles.disabledButton,
          ]}
        >
          <Text style={styles.buttonText}>
            {saving ? 'Saving...' : "Save Today's Weight"}
          </Text>
        </Pressable>

        <Text style={styles.description}>
          Saving again today updates today's entry instead of creating a
          duplicate.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>WEIGHT TREND</Text>
        <View style={styles.rangeRow}>
          {(['30D', '90D', 'All'] as TrendRange[]).map((option) => (
            <Chip
              key={option}
              label={option}
              active={range === option}
              onPress={() => setRange(option)}
            />
          ))}
        </View>
        {loading ? (
          <Text style={styles.description}>Loading your weight history...</Text>
        ) : (
          <WeightTrend entries={entries} targetWeight={targetWeight} range={range} />
        )}
        {weightInsight ? (
          <View style={styles.insightWrap}>
            <InsightRow insight={weightInsight} />
          </View>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>MORE</Text>
        {[
          { emoji: '📊', title: 'Insights', sub: 'Weekly report, streaks, records and badges', route: ROUTES.insights },
          { emoji: '📏', title: 'Body measurements', sub: 'Chest, arms, waist and more, in cm', route: ROUTES.measurements },
          { emoji: '📸', title: 'Progress photos', sub: 'Before and after, private on your phone', route: ROUTES.photos },
          { emoji: '🗂️', title: 'Workout history', sub: 'Every workout, set by set', route: ROUTES.history },
          { emoji: '📥', title: 'Import & export', sub: 'Strong, Hevy and FitNotes CSV in, CSV out', route: ROUTES.importExport },
        ].map((item, index) => (
          <Pressable
            key={item.title}
            onPress={() => router.navigate(item.route)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.toolRow, index > 0 && styles.toolDivider, pressed && styles.pressedButton]}
          >
            <Text style={styles.toolEmoji}>{item.emoji}</Text>
            <View style={styles.toolText}>
              <Text style={styles.toolTitle}>{item.title}</Text>
              <Text style={styles.toolSub}>{item.sub}</Text>
            </View>
            <Text style={styles.toolArrow}>›</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>RECENT ENTRIES</Text>

        {loading ? (
          <Text style={styles.description}>Loading entries...</Text>
        ) : sortedHistory.length === 0 ? (
          <Text style={styles.description}>
            Your saved weigh-ins will appear here.
          </Text>
        ) : (
          sortedHistory.map((entry) => (
            <View key={entry.id} style={styles.historyRow}>
              <View>
                <Text style={styles.historyWeight}>
                  {entry.weight.toFixed(1)} kg
                </Text>
                <Text style={styles.historyDate}>
                  {formatDate(entry.date)}
                </Text>
              </View>

              <Pressable
                onPress={() => deleteEntry(entry)}
                accessibilityRole="button"
                accessibilityLabel={`Delete weight entry for ${formatDate(entry.date)}`}
                hitSlop={8}
              >
                <Text style={styles.deleteText}>Delete</Text>
              </Pressable>
            </View>
          ))
        )}
      </View>

      <SectionHeading title="Lifts" />
      <View style={styles.card}>
        <Pressable
          onPress={() => router.navigate(ROUTES.exerciseProgress)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.toolRow, pressed && styles.pressedButton]}
        >
          <Text style={styles.toolEmoji}>📈</Text>
          <View style={styles.toolText}>
            <Text style={styles.toolTitle}>Exercise progress</Text>
            <Text style={styles.toolSub}>Weight, reps and volume for each exercise over time</Text>
          </View>
          <Text style={styles.toolArrow}>›</Text>
        </Pressable>
      </View>
      {data ? <LiftsSection workouts={data.workouts} /> : null}
      <MusclesCard />
      {data ? <StrengthLevels workouts={data.workouts} bodyKg={currentWeight} /> : null}

      <SectionHeading title="Effort" />
      {data ? <EffortSection workouts={data.workouts} /> : null}

      <Text style={styles.footer}>CONSISTENCY BUILDS PROGRESS.</Text>
    </ScrollView>
  );
}

const styles = themedStyles(() => ({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  content: {
    padding: 20,
    paddingTop: 64,
    paddingBottom: 40,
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
    marginBottom: 28,
  },
  card: {
    backgroundColor: glass.fill, ...glass.web,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: glass.edge, ...glass.lit,
    padding: 20,
    marginBottom: 16,
  },
  cardTitle: {
    color: palette.accent,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  weightValue: {
    color: '#FFFFFF',
    fontSize: 38,
    fontWeight: '800',
    marginTop: 12,
  },
  unit: {
    color: palette.accent,
    fontSize: 20,
  },
  goalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 14,
    marginBottom: 14,
  },
  description: {
    color: '#C3C7D1',
    fontSize: 13,
    lineHeight: 21,
    marginTop: 10,
  },
  progressBackground: {
    height: 8,
    backgroundColor: glass.track,
    borderRadius: 8,
    overflow: 'hidden',
    marginTop: 4,
  },
  progressFill: {
    height: 8,
    backgroundColor: palette.accent,
    borderRadius: 8,
  },
  goalText: {
    color: palette.accent,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 12,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    gap: 10,
  },
  input: {
    flex: 1,
    backgroundColor: glass.fillInset,
    borderColor: glass.edge,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    color: '#FFFFFF',
    fontSize: 17,
  },
  inputUnit: {
    color: palette.accent,
    fontSize: 16,
    fontWeight: '800',
  },
  primaryButton: {
    backgroundColor: palette.accent,
    borderRadius: 12,
    padding: 15,
    alignItems: 'center',
    marginTop: 16,
  },
  pressedButton: {
    opacity: 0.8,
  },
  disabledButton: {
    opacity: 0.5,
  },
  buttonText: {
    color: '#11150A',
    fontWeight: '800',
    fontSize: 15,
  },
  emptyChart: {
    paddingVertical: 12,
  },
  emptyChartTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    marginTop: 10,
  },
  chartContainer: {
    marginTop: 16,
  },
  chart: {
    height: 150,
    width: '100%',
    maxWidth: 290,
    alignSelf: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  chartPoint: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: palette.accent,
    zIndex: 2,
  },
  chartLine: {
    position: 'absolute',
    height: 2,
    backgroundColor: palette.accent,
    transformOrigin: 'left center',
  },
  chartLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  chartLabel: {
    color: '#858B99',
    fontSize: 10,
  },
  historyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: glass.edge,
  },
  historyWeight: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  historyDate: {
    color: '#858B99',
    fontSize: 12,
    marginTop: 5,
  },
  deleteText: {
    color: '#FF7B7B',
    fontSize: 13,
    fontWeight: '700',
  },
  footer: {
    color: '#606675',
    fontSize: 10,
    letterSpacing: 2,
    textAlign: 'center',
    marginTop: 18,
  },

  statRow: { flexDirection: 'row', gap: 10, marginTop: 16, marginBottom: 6 },
  rangeRow: { flexDirection: 'row', gap: 8, marginTop: 12, marginBottom: 14 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10 },
  legendItem: { color: '#858B99', fontSize: 11, fontWeight: '700' },
  insightWrap: { marginTop: 16 },
  toolRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13 },
  toolDivider: { borderTopWidth: 1, borderTopColor: glass.edge },
  toolEmoji: { fontSize: 22 },
  toolText: { flex: 1 },
  toolTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  toolSub: { color: '#858B99', fontSize: 12, marginTop: 3, lineHeight: 17 },
  toolArrow: { color: palette.accent, fontSize: 24, fontWeight: '700' },
}));

export default function ProgressScreenGated() {
  return (
    <FocusGate>
      <ProgressScreen />
    </FocusGate>
  );
}
