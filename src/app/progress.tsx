import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { glass } from '../constants/glassTheme';
import { FocusGate } from '../components/ui/FocusGate';
import { palette, themedStyles } from '../constants/themes';

type WeightEntry = {
  id: string;
  date: string;
  weight: number;
};

const STORAGE_KEY = '@fittrack_ai_weight_history_v1';
const STARTING_WEIGHT = 57;
const TARGET_WEIGHT = 70;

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

function WeightChart({ entries }: { entries: WeightEntry[] }) {
  const chartEntries = entries.slice(-7);

  if (chartEntries.length < 2) {
    return (
      <View style={styles.emptyChart}>
        <Text style={styles.emptyChartTitle}>Your chart is getting started</Text>
        <Text style={styles.description}>
          Log your weight on at least two different days to see your progress
          chart here.
        </Text>
      </View>
    );
  }

  const chartWidth = 290;
  const chartHeight = 150;
  const padding = 20;
  const values = chartEntries.map((entry) => entry.weight);
  const minWeight = Math.min(...values, TARGET_WEIGHT > Math.max(...values)
    ? Math.min(...values)
    : Math.max(...values));
  const maxWeight = Math.max(...values);
  const range = Math.max(maxWeight - minWeight, 1);

  const points = chartEntries.map((entry, index) => {
    const x =
      padding +
      (index / (chartEntries.length - 1)) * (chartWidth - padding * 2);
    const y =
      chartHeight -
      padding -
      ((entry.weight - minWeight) / range) * (chartHeight - padding * 2);

    return { ...entry, x, y };
  });

  return (
    <View style={styles.chartContainer}>
      <View style={styles.chart}>
        {points.map((point, index) => (
          <View
            key={point.id}
            style={[
              styles.chartPoint,
              {
                left: point.x - 5,
                top: point.y - 5,
              },
            ]}
          />
        ))}

        {points.slice(0, -1).map((point, index) => {
          const nextPoint = points[index + 1];
          const dx = nextPoint.x - point.x;
          const dy = nextPoint.y - point.y;
          const length = Math.sqrt(dx * dx + dy * dy);
          const angle = Math.atan2(dy, dx);

          return (
            <View
              key={`line-${point.id}`}
              style={[
                styles.chartLine,
                {
                  left: point.x,
                  top: point.y,
                  width: length,
                  transform: [{ rotate: `${angle}rad` }],
                },
              ]}
            />
          );
        })}
      </View>

      <View style={styles.chartLabels}>
        <Text style={styles.chartLabel}>
          {formatDate(chartEntries[0].date)}
        </Text>
        <Text style={styles.chartLabel}>
          {formatDate(chartEntries[chartEntries.length - 1].date)}
        </Text>
      </View>

      <Text style={styles.description}>
        Showing your last {chartEntries.length} recorded entries.
      </Text>
    </View>
  );
}

function ProgressScreen() {
  const [entries, setEntries] = useState<WeightEntry[]>([]);
  const [weightInput, setWeightInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadEntries = useCallback(async () => {
    try {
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
      Alert.alert('Unable to load', 'Your weight history could not be loaded.');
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
  const currentWeight = latestEntry?.weight ?? STARTING_WEIGHT;

  const remaining = Math.max(0, TARGET_WEIGHT - currentWeight);
  const gained = currentWeight - STARTING_WEIGHT;
  const goalProgress = Math.min(
    100,
    Math.max(0, (gained / (TARGET_WEIGHT - STARTING_WEIGHT)) * 100),
  );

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
      Alert.alert(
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

      Alert.alert('Weight saved', `${parsedWeight.toFixed(1)} kg recorded.`);
    } catch (error) {
      console.warn('Could not save weight:', error);
      Alert.alert('Unable to save', 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const deleteEntry = (entry: WeightEntry) => {
    Alert.alert(
      'Delete weight entry?',
      `Remove the ${entry.weight.toFixed(1)} kg entry from ${formatDate(entry.date)}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                const updatedEntries = entries.filter(
                  (item) => item.id !== entry.id,
                );

                await AsyncStorage.setItem(
                  STORAGE_KEY,
                  JSON.stringify(updatedEntries),
                );

                setEntries(updatedEntries);
              } catch (error) {
                console.warn('Could not delete weight:', error);
                Alert.alert('Unable to delete', 'Please try again.');
              }
            })();
          },
        },
      ],
    );
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.heading}>Your Progress</Text>
      <Text style={styles.subtitle}>
        Small improvements. Stronger every day. 💪
      </Text>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>CURRENT WEIGHT</Text>

        <Text style={styles.weightValue}>
          {currentWeight.toFixed(1)}{' '}
          <Text style={styles.unit}>kg</Text>
        </Text>

        <View style={styles.goalRow}>
          <Text style={styles.description}>Starting: {STARTING_WEIGHT} kg</Text>
          <Text style={styles.description}>Goal: {TARGET_WEIGHT} kg</Text>
        </View>

        <View style={styles.progressBackground}>
          <View
            style={[styles.progressFill, { width: `${goalProgress}%` }]}
          />
        </View>

        <Text style={styles.goalText}>
          {remaining === 0
            ? '🎉 You have reached your target weight!'
            : `${remaining.toFixed(1)} kg to go to reach your goal`}
        </Text>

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
        <Text style={styles.cardTitle}>WEIGHT HISTORY</Text>
        {loading ? (
          <Text style={styles.description}>Loading your weight history...</Text>
        ) : (
          <WeightChart entries={entries} />
        )}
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
}));

export default function ProgressScreenGated() {
  return (
    <FocusGate>
      <ProgressScreen />
    </FocusGate>
  );
}
