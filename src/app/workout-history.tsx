import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { TouchableOpacity } from '../components/ui/Haptic';
import { glass } from '../constants/glassTheme';
import { FocusGate } from '../components/ui/FocusGate';
import { palette, themedStyles } from '../constants/themes';
import { formatDurationShort } from '../lib/dates';

const HISTORY_STORAGE_KEY = '@fittrack_ai_workout_history_v1';

type WorkoutSet = { weight: string; reps: string; completed: boolean };
type Exercise = { id: string; name: string; muscle: string; sets: WorkoutSet[] };
type WorkoutHistoryEntry = {
  id: string;
  date: string;
  day: string;
  exercises: Exercise[];
  completedSets: number;
  totalSets: number;
  totalVolume: number;
  /** Saved by newer versions of the Workout screen. */
  durationSec?: number;
  prs?: number;
  notes?: string;
};
type Filter = 'All' | 'This week' | 'This month';

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    weekday: 'short', year: 'numeric', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit',
  });
}

function isWithinFilter(dateValue: string, filter: Filter) {
  if (filter === 'All') return true;
  const date = new Date(dateValue);
  const now = new Date();
  if (Number.isNaN(date.getTime())) return false;
  if (filter === 'This month') {
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  }
  const start = new Date(now);
  const weekday = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - weekday);
  start.setHours(0, 0, 0, 0);
  return date >= start;
}

function WorkoutHistoryScreen() {
  const router = useRouter();
  const [history, setHistory] = useState<WorkoutHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('All');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [newExerciseName, setNewExerciseName] = useState('');
  const [newExerciseMuscle, setNewExerciseMuscle] = useState('');

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const saved = await AsyncStorage.getItem(HISTORY_STORAGE_KEY);
      if (!saved) {
        setHistory([]);
      } else {
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setHistory((parsed as WorkoutHistoryEntry[]).sort(
            (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
          ));
        } else {
          setHistory([]);
        }
      }
    } catch (error) {
      console.error('Could not load workout history:', error);
      if (Platform.OS === 'web') window.alert('Could not load workout history. Please reopen this screen.');
      else Alert.alert('Could not load history', 'Please reopen this screen.');
      setHistory([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { void loadHistory(); }, [loadHistory]));

  const visibleHistory = useMemo(
    () => history.filter((entry) => isWithinFilter(entry.date, filter)),
    [history, filter],
  );

  function updateHistorySet(
    entryId: string,
    exerciseId: string,
    setIndex: number,
    field: 'weight' | 'reps' | 'completed',
    value: string | boolean,
  ) {
    setHistory((current) => current.map((entry) => {
      if (entry.id !== entryId) return entry;
      const exercises = entry.exercises.map((exercise) => {
        if (exercise.id !== exerciseId) return exercise;
        const sets = exercise.sets.map((set, index) =>
          index === setIndex ? { ...set, [field]: value } : set,
        );
        return { ...exercise, sets };
      });
      const allSets = exercises.flatMap((exercise) => exercise.sets || []);
      const completedSets = allSets.filter((set) => set.completed).length;
      const totalSets = allSets.length;
      const totalVolume = exercises.reduce((total, exercise) =>
        total + (exercise.sets || []).reduce((sum, set) =>
          sum + (set.completed ? (Number(set.weight) || 0) * (Number(set.reps) || 0) : 0), 0), 0);
      return { ...entry, exercises, completedSets, totalSets, totalVolume };
    }));
  }

  function recalculateEntry(entry: WorkoutHistoryEntry, exercises: Exercise[]): WorkoutHistoryEntry {
    const allSets = exercises.flatMap((exercise) => exercise.sets || []);
    return {
      ...entry,
      exercises,
      completedSets: allSets.filter((set) => set.completed).length,
      totalSets: allSets.length,
      totalVolume: exercises.reduce((total, exercise) =>
        total + (exercise.sets || []).reduce((sum, set) =>
          sum + (set.completed ? (Number(set.weight) || 0) * (Number(set.reps) || 0) : 0), 0), 0),
    };
  }

  function addExerciseToHistory(entryId: string) {
    const name = newExerciseName.trim();
    if (!name) {
      if (Platform.OS === 'web') window.alert('Enter an exercise name first.');
      else Alert.alert('Exercise name required', 'Enter an exercise name first.');
      return;
    }
    setHistory((current) => current.map((entry) => {
      if (entry.id !== entryId) return entry;
      const exercise: Exercise = {
        id: `history-ex-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        muscle: newExerciseMuscle.trim() || 'Other',
        sets: [1, 2, 3].map(() => ({ weight: '', reps: '', completed: false })),
      };
      return recalculateEntry(entry, [...(entry.exercises || []), exercise]);
    }));
    setNewExerciseName('');
    setNewExerciseMuscle('');
  }

  function removeExerciseFromHistory(entryId: string, exerciseId: string) {
    const remove = () => setHistory((current) => current.map((entry) =>
      entry.id !== entryId ? entry : recalculateEntry(
        entry,
        (entry.exercises || []).filter((exercise) => exercise.id !== exerciseId),
      ),
    ));
    if (Platform.OS === 'web') {
      if (window.confirm('Remove this exercise from the saved workout?')) remove();
    } else {
      Alert.alert('Remove exercise?', 'This removes the exercise and its sets from this workout history entry.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: remove },
      ]);
    }
  }

  async function saveEditedEntry(entryId: string) {
    setSavingEdit(true);
    try {
      await AsyncStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
      setEditingId(null);
      if (Platform.OS === 'web') window.alert('Workout history updated successfully.');
      else Alert.alert('Saved', 'Workout history updated successfully.');
    } catch (error) {
      console.error('Could not save edited workout:', error);
      if (Platform.OS === 'web') window.alert('Could not save changes. Please try again.');
      else Alert.alert('Save failed', 'Could not save changes. Please try again.');
    } finally {
      setSavingEdit(false);
    }
  }

  function cancelEditing() {
    setEditingId(null);
    void loadHistory();
  }

  async function deleteEntry(entry: WorkoutHistoryEntry) {
    const remove = async () => {
      const next = history.filter((item) => item.id !== entry.id);
      try {
        await AsyncStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
        setHistory(next);
        if (expandedId === entry.id) setExpandedId(null);
      } catch (error) {
        console.error('Could not delete workout history entry:', error);
        if (Platform.OS === 'web') window.alert('Could not delete this workout. Please try again.');
        else Alert.alert('Error', 'Could not delete this workout. Please try again.');
      }
    };
    if (Platform.OS === 'web') {
      if (window.confirm('Delete this workout from history? This cannot be undone.')) await remove();
    } else {
      Alert.alert('Delete workout?', 'This removes the entry from your history.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => { void remove(); } },
      ]);
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
        <Text style={styles.backText}>‹ Back to Workout</Text>
      </TouchableOpacity>
      <Text style={styles.eyebrow}>FITTRACK AI</Text>
      <Text style={styles.heading}>Workout History</Text>
      <Text style={styles.subtitle}>Every finished workout, saved on this device.</Text>

      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{history.length}</Text>
          <Text style={styles.statLabel}>Workouts saved</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{history.reduce((sum, item) => sum + (item.completedSets || 0), 0)}</Text>
          <Text style={styles.statLabel}>Sets completed</Text>
        </View>
      </View>

      <View style={styles.filters}>
        {(['All', 'This week', 'This month'] as Filter[]).map((item) => (
          <TouchableOpacity key={item} onPress={() => setFilter(item)} style={[styles.filterButton, filter === item && styles.filterActive]}>
            <Text style={[styles.filterText, filter === item && styles.filterTextActive]}>{item}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <View style={styles.emptyCard}><ActivityIndicator color={palette.accent} /><Text style={styles.emptyText}>Loading your history...</Text></View>
      ) : visibleHistory.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyIcon}>📋</Text>
          <Text style={styles.cardTitle}>No workouts here yet</Text>
          <Text style={styles.emptyText}>{history.length === 0 ? 'Finish a workout and it will appear here.' : 'No workouts match this filter. Try All.'}</Text>
          <TouchableOpacity style={styles.primaryButton} onPress={() => router.navigate('/workout')}>
            <Text style={styles.primaryButtonText}>Go to Workout</Text>
          </TouchableOpacity>
        </View>
      ) : visibleHistory.map((entry) => {
        const expanded = expandedId === entry.id;
        return (
          <View key={entry.id} style={styles.workoutCard}>
            <TouchableOpacity onPress={() => setExpandedId(expanded ? null : entry.id)} activeOpacity={0.8}>
              <View style={styles.cardTopRow}>
                <View style={styles.flexOne}>
                  <Text style={styles.dayLabel}>{entry.day || 'Workout'} WORKOUT</Text>
                  <Text style={styles.cardTitle}>{(entry.exercises || []).length} exercises</Text>
                </View>
                <Text style={styles.expandLabel}>{expanded ? '− Hide' : '+ Details'}</Text>
              </View>
              <Text style={styles.dateText}>{formatDate(entry.date)}</Text>
              <View style={styles.metricsRow}>
                <View style={styles.metric}><Text style={styles.metricValue}>{entry.completedSets ?? 0}/{entry.totalSets ?? 0}</Text><Text style={styles.metricLabel}>Sets</Text></View>
                <View style={styles.metric}><Text style={styles.metricValue}>{Math.round(entry.totalVolume || 0).toLocaleString()}</Text><Text style={styles.metricLabel}>Volume (kg)</Text></View>
                {entry.durationSec ? (
                  <View style={styles.metric}><Text style={styles.metricValue}>{formatDurationShort(entry.durationSec)}</Text><Text style={styles.metricLabel}>Time</Text></View>
                ) : null}
              </View>
              {entry.prs ? (
                <Text style={styles.prLine}>🏆 {entry.prs} personal record{entry.prs === 1 ? '' : 's'}</Text>
              ) : null}
              {entry.notes ? <Text style={styles.noteLine}>“{entry.notes}”</Text> : null}
            </TouchableOpacity>
            {expanded && (
              <View style={styles.details}>
                {(entry.exercises || []).map((exercise, index) => (
                  <View key={exercise.id || `${entry.id}-${index}`} style={styles.exerciseDetail}>
                    <View style={styles.exerciseHeader}>
                      <View style={styles.flexOne}>
                        <Text style={styles.exerciseName}>{index + 1}. {exercise.name}</Text>
                        <Text style={styles.muscleText}>{exercise.muscle}</Text>
                      </View>
                      {editingId === entry.id && (
                        <TouchableOpacity style={styles.removeExerciseButton} onPress={() => removeExerciseFromHistory(entry.id, exercise.id)}>
                          <Text style={styles.removeExerciseText}>Remove</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                    {(exercise.sets || []).map((set, setIndex) => (
                      editingId === entry.id ? (
                        <View key={`${exercise.id}-set-${setIndex}`} style={styles.editSetRow}>
                          <Text style={styles.editSetLabel}>Set {setIndex + 1}</Text>
                          <View style={styles.inputGroup}>
                            <Text style={styles.inputLabel}>KG</Text>
                            <TextInput
                              style={styles.setInput}
                              value={String(set.weight ?? '')}
                              onChangeText={(value) => updateHistorySet(entry.id, exercise.id, setIndex, 'weight', value)}
                              keyboardType="decimal-pad"
                              placeholder="0"
                              placeholderTextColor="#626979"
                            />
                          </View>
                          <View style={styles.inputGroup}>
                            <Text style={styles.inputLabel}>REPS</Text>
                            <TextInput
                              style={styles.setInput}
                              value={String(set.reps ?? '')}
                              onChangeText={(value) => updateHistorySet(entry.id, exercise.id, setIndex, 'reps', value)}
                              keyboardType="number-pad"
                              placeholder="0"
                              placeholderTextColor="#626979"
                            />
                          </View>
                          <TouchableOpacity
                            style={[styles.doneToggle, set.completed && styles.doneToggleActive]}
                            onPress={() => updateHistorySet(entry.id, exercise.id, setIndex, 'completed', !set.completed)}
                          >
                            <Text style={[styles.doneToggleText, set.completed && styles.doneToggleTextActive]}>{set.completed ? '✓ Done' : 'Mark done'}</Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <Text key={`${exercise.id}-set-${setIndex}`} style={styles.setDetail}>
                          Set {setIndex + 1}: {set.weight || '0'} kg × {set.reps || '0'} reps {set.completed ? '· ✓ Completed' : '· Not completed'}
                        </Text>
                      )
                    ))}
                  </View>
                ))}
                {editingId === entry.id && (
                  <View style={styles.addExerciseCard}>
                    <Text style={styles.addExerciseTitle}>Add exercise</Text>
                    <TextInput
                      style={styles.exerciseInput}
                      value={newExerciseName}
                      onChangeText={setNewExerciseName}
                      placeholder="Exercise name (e.g. Cable Fly)"
                      placeholderTextColor="#626979"
                    />
                    <TextInput
                      style={styles.exerciseInput}
                      value={newExerciseMuscle}
                      onChangeText={setNewExerciseMuscle}
                      placeholder="Muscle group (optional)"
                      placeholderTextColor="#626979"
                    />
                    <TouchableOpacity style={styles.addExerciseButton} onPress={() => addExerciseToHistory(entry.id)}>
                      <Text style={styles.addExerciseButtonText}>+ Add 3 sets</Text>
                    </TouchableOpacity>
                    <Text style={styles.addExerciseHint}>New exercises start with 3 blank sets. Enter kg and reps above, then save changes.</Text>
                  </View>
                )}
                {editingId === entry.id ? (
                  <View style={styles.editActions}>
                    <TouchableOpacity style={styles.saveButton} disabled={savingEdit} onPress={() => void saveEditedEntry(entry.id)}>
                      <Text style={styles.saveButtonText}>{savingEdit ? 'Saving...' : 'Save changes'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.cancelButton} disabled={savingEdit} onPress={cancelEditing}>
                      <Text style={styles.cancelButtonText}>Cancel</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity style={styles.editButton} onPress={() => { setNewExerciseName(''); setNewExerciseMuscle(''); setEditingId(entry.id); }}>
                    <Text style={styles.editButtonText}>Edit weights / reps / sets</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.deleteButton} onPress={() => void deleteEntry(entry)}>
                  <Text style={styles.deleteText}>Delete from history</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        );
      })}
      <Text style={styles.footer}>History is stored locally on this device. It won't sync to another device automatically.</Text>
    </ScrollView>
  );
}

const styles = themedStyles(() => ({
  screen: { flex: 1, backgroundColor: 'transparent' },
  container: { padding: 20, paddingTop: 55, paddingBottom: 100, maxWidth: 760, width: '100%', alignSelf: 'center' },
  backButton: { alignSelf: 'flex-start', paddingVertical: 9, paddingHorizontal: 12, backgroundColor: glass.fill, ...glass.web, borderRadius: 10, marginBottom: 22 },
  backText: { color: palette.accent, fontSize: 13, fontWeight: '800' },
  eyebrow: { color: palette.accent, fontSize: 11, fontWeight: '800', letterSpacing: 2, marginBottom: 8 },
  heading: { color: '#FFFFFF', fontSize: 30, fontWeight: '800' },
  subtitle: { color: '#858B99', fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 20 },
  statsRow: { flexDirection: 'row', gap: 12, marginBottom: 18 },
  statCard: { flex: 1, backgroundColor: glass.fill, ...glass.web, borderColor: glass.edge, ...glass.lit, borderWidth: 1, borderRadius: 15, padding: 17 },
  statNumber: { color: palette.accent, fontSize: 24, fontWeight: '900' },
  statLabel: { color: '#858B99', fontSize: 12, marginTop: 6 },
  filters: { flexDirection: 'row', gap: 8, marginBottom: 18 },
  filterButton: { flex: 1, alignItems: 'center', paddingVertical: 11, paddingHorizontal: 8, backgroundColor: glass.fill, ...glass.web, borderRadius: 10, borderWidth: 1, borderColor: glass.edge, ...glass.lit },
  filterActive: { backgroundColor: palette.accent, borderColor: palette.accent },
  filterText: { color: '#C3C7D1', fontSize: 12, fontWeight: '800' },
  filterTextActive: { color: '#10130B' },
  emptyCard: { alignItems: 'center', backgroundColor: glass.fill, ...glass.web, borderWidth: 1, borderColor: glass.edge, ...glass.lit, borderRadius: 18, padding: 25, marginTop: 4 },
  emptyIcon: { fontSize: 36, marginBottom: 10 },
  emptyText: { color: '#858B99', fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 10 },
  cardTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', marginTop: 3 },
  primaryButton: { backgroundColor: palette.accent, borderRadius: 11, paddingVertical: 12, paddingHorizontal: 18, marginTop: 18 },
  primaryButtonText: { color: '#10130B', fontSize: 13, fontWeight: '900' },
  workoutCard: { backgroundColor: glass.fill, ...glass.web, borderWidth: 1, borderColor: glass.edge, ...glass.lit, borderRadius: 17, padding: 17, marginBottom: 13 },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  flexOne: { flex: 1 },
  dayLabel: { color: palette.accent, fontSize: 10, fontWeight: '900', letterSpacing: 1.2, marginBottom: 5 },
  expandLabel: { color: palette.accent, fontSize: 12, fontWeight: '800' },
  dateText: { color: '#858B99', fontSize: 12, marginTop: 9 },
  metricsRow: { flexDirection: 'row', gap: 10, marginTop: 15 },
  metric: { flex: 1, backgroundColor: glass.fillInset, borderRadius: 10, padding: 11 },
  metricValue: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  metricLabel: { color: '#858B99', fontSize: 10, marginTop: 4 },
  details: { borderTopWidth: 1, borderTopColor: glass.edge, marginTop: 16, paddingTop: 14 },
  exerciseDetail: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: glass.edge },
  exerciseHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  removeExerciseButton: { backgroundColor: glass.danger, borderRadius: 7, paddingHorizontal: 9, paddingVertical: 7 },
  removeExerciseText: { color: '#FCA5A5', fontSize: 10, fontWeight: '800' },
  addExerciseCard: { backgroundColor: glass.fillInset, borderColor: glass.edge, borderWidth: 1, borderRadius: 11, padding: 12, marginTop: 14 },
  addExerciseTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '900', marginBottom: 9 },
  exerciseInput: { color: '#FFFFFF', backgroundColor: glass.fillRaised, borderColor: glass.edge, borderWidth: 1, borderRadius: 8, minHeight: 40, paddingHorizontal: 10, paddingVertical: 8, fontSize: 13, marginBottom: 8 },
  addExerciseButton: { alignSelf: 'flex-start', backgroundColor: palette.accent, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, marginTop: 2 },
  addExerciseButtonText: { color: '#10130B', fontSize: 11, fontWeight: '900' },
  addExerciseHint: { color: '#858B99', fontSize: 11, lineHeight: 16, marginTop: 8 },
  exerciseName: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  muscleText: { color: palette.accent, fontSize: 11, marginTop: 4, marginBottom: 6 },
  setDetail: { color: '#C3C7D1', fontSize: 12, lineHeight: 20 },
  editSetRow: { flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap', marginTop: 9, padding: 9, backgroundColor: glass.fillInset, borderRadius: 10 },
  editSetLabel: { color: '#C3C7D1', fontSize: 12, fontWeight: '800', minWidth: 42 },
  inputGroup: { minWidth: 58 },
  inputLabel: { color: '#858B99', fontSize: 9, fontWeight: '800', marginBottom: 4 },
  setInput: { color: '#FFFFFF', backgroundColor: glass.fillRaised, borderColor: glass.edge, borderWidth: 1, borderRadius: 7, minWidth: 58, height: 38, paddingHorizontal: 8, paddingVertical: 5, fontSize: 14 },
  doneToggle: { backgroundColor: glass.fillRaised, borderRadius: 7, paddingHorizontal: 9, paddingVertical: 10, marginTop: 13 },
  doneToggleActive: { backgroundColor: palette.accent },
  doneToggleText: { color: '#C3C7D1', fontSize: 10, fontWeight: '800' },
  doneToggleTextActive: { color: '#10130B' },
  editButton: { alignSelf: 'flex-start', backgroundColor: glass.tint, borderRadius: 9, paddingVertical: 10, paddingHorizontal: 13, marginTop: 15 },
  editButtonText: { color: palette.accent, fontSize: 12, fontWeight: '800' },
  editActions: { flexDirection: 'row', gap: 9, marginTop: 15 },
  saveButton: { backgroundColor: palette.accent, borderRadius: 9, paddingVertical: 11, paddingHorizontal: 14 },
  saveButtonText: { color: '#10130B', fontSize: 12, fontWeight: '900' },
  cancelButton: { backgroundColor: glass.fillRaised, borderRadius: 9, paddingVertical: 11, paddingHorizontal: 14 },
  cancelButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  deleteButton: { alignSelf: 'flex-start', backgroundColor: glass.danger, borderRadius: 9, paddingVertical: 10, paddingHorizontal: 13, marginTop: 15 },
  deleteText: { color: '#FCA5A5', fontSize: 12, fontWeight: '800' },
  footer: { color: '#626979', textAlign: 'center', fontSize: 12, lineHeight: 19, marginTop: 20 },

  prLine: { color: palette.accent, fontSize: 12.5, fontWeight: '800', marginTop: 12 },
  noteLine: { color: '#9CA3AF', fontSize: 12.5, lineHeight: 18, fontStyle: 'italic', marginTop: 8 },
}));

export default function WorkoutHistoryScreenGated() {
  return (
    <FocusGate>
      <WorkoutHistoryScreen />
    </FocusGate>
  );
}
