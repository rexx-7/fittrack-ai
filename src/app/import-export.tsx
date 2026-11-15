import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Share, Text, TextInput, View } from 'react-native';

import { FocusGate } from '../components/ui/FocusGate';
import { ActionButton, Chip, Panel, Screen, SectionTitle, TONE, Tile } from '../components/ui/kit';
import { glass } from '../constants/glassTheme';
import { themedStyles } from '../constants/themes';
import { ImportPreview, WeightUnit, detectSource, importCsv, mergeImported, weightsToCsv, workoutsToCsv } from '../lib/csv';
import { normalizeWeights } from '../lib/body';
import { notify } from '../lib/dialogs';
import { normalizeHistory } from '../lib/fitness';
import { KEYS } from '../lib/keys';

const SOURCE_NAME = { strong: 'Strong', hevy: 'Hevy', fitnotes: 'FitNotes' } as const;

function ImportExportScreen() {
  const [workoutCount, setWorkoutCount] = useState(0);
  const [pasted, setPasted] = useState('');
  const [unit, setUnit] = useState<WeightUnit>('kg');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(KEYS.history);
      setWorkoutCount(normalizeHistory(raw ? JSON.parse(raw) : []).length);
    } catch {
      setWorkoutCount(0);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const check = (text: string, chosenUnit: WeightUnit) => {
    setProblem('');
    setPreview(null);
    if (!text.trim()) return;
    if (!detectSource(text)) {
      setProblem('This does not look like a Strong, Hevy or FitNotes export. Paste the whole CSV text, including the first line with the column names.');
      return;
    }
    const result = importCsv(text, chosenUnit);
    if (!result || result.workouts.length === 0) {
      setProblem('No sets with reps were found in this file.');
      return;
    }
    setPreview(result);
  };

  const changeUnit = (next: WeightUnit) => {
    setUnit(next);
    if (pasted.trim()) check(pasted, next);
  };

  const save = async () => {
    if (!preview) return;
    setSaving(true);
    try {
      const raw = await AsyncStorage.getItem(KEYS.history);
      const existing: unknown[] = raw ? JSON.parse(raw) : [];
      const { next, added, skipped } = mergeImported(Array.isArray(existing) ? existing : [], preview.workouts);
      await AsyncStorage.setItem(KEYS.history, JSON.stringify(next));
      setPasted('');
      setPreview(null);
      await load();
      notify(
        added > 0 ? `Imported ${added} workout${added === 1 ? '' : 's'}` : 'Nothing new to import',
        skipped > 0 ? `${skipped} were already in your history and were skipped.` : 'Your history and records now include them.',
      );
    } catch (error) {
      console.warn('Import failed:', error);
      notify('Import failed', 'Nothing was changed. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const exportWorkouts = async () => {
    try {
      const raw = await AsyncStorage.getItem(KEYS.history);
      const csv = workoutsToCsv(normalizeHistory(raw ? JSON.parse(raw) : []));
      await Share.share({ title: 'FitTrack AI workouts (CSV)', message: csv });
    } catch {
      notify('Could not share', 'Sharing is not available here.');
    }
  };

  const exportWeights = async () => {
    try {
      const raw = await AsyncStorage.getItem(KEYS.weight);
      const csv = weightsToCsv(normalizeWeights(raw ? JSON.parse(raw) : []));
      await Share.share({ title: 'FitTrack AI weigh-ins (CSV)', message: csv });
    } catch {
      notify('Could not share', 'Sharing is not available here.');
    }
  };

  const fmt = (iso?: string) =>
    iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';

  return (
    <Screen
      title="Import & export"
      subtitle="Bring your history from Strong, Hevy or FitNotes, or take your workouts out as a spreadsheet."
    >
      <SectionTitle title="Import workouts" />
      <Panel>
        <Text style={styles.note}>
          Export your history from the other app as CSV, open the file, copy all of its text, and paste it below. Running the
          same import twice never adds duplicates. Exercise names are kept as written in the file.
        </Text>

        <TextInput
          style={styles.box}
          value={pasted}
          onChangeText={(t) => {
            setPasted(t);
            check(t, unit);
          }}
          placeholder="Paste the CSV text here"
          placeholderTextColor="#6B7280"
          multiline
          autoCorrect={false}
          autoCapitalize="none"
          accessibilityLabel="CSV text to import"
        />

        {preview?.unitIsAssumed || (!preview && pasted.trim() && !problem) ? (
          <>
            <Text style={styles.note}>Strong does not say which unit its weights use. Which do you use?</Text>
            <View style={styles.row}>
              <Chip label="Kilograms (kg)" active={unit === 'kg'} onPress={() => changeUnit('kg')} />
              <Chip label="Pounds (lb)" active={unit === 'lb'} onPress={() => changeUnit('lb')} />
            </View>
          </>
        ) : null}

        {problem ? <Text style={styles.error}>{problem}</Text> : null}

        {preview ? (
          <View style={styles.checkedBox}>
            <Text style={styles.checkedTitle}>Found a {SOURCE_NAME[preview.source]} export ✓</Text>
            <View style={styles.tiles}>
              <Tile value={String(preview.workouts.length)} label="Workouts" />
              <Tile value={String(preview.sets)} label="Sets" />
              <Tile value={String(preview.exercises)} label="Exercises" />
            </View>
            <Text style={styles.note}>
              {fmt(preview.firstDate)} to {fmt(preview.lastDate)}. Weights read as {preview.unit === 'lb' ? 'pounds and converted to kg' : 'kg'}.
              {preview.skippedRows > 0 ? ` ${preview.skippedRows} rows without reps (like cardio) were skipped.` : ''}
            </Text>
            <ActionButton title={saving ? 'Importing…' : 'Import into my history'} onPress={save} disabled={saving} />
          </View>
        ) : null}
      </Panel>

      <SectionTitle title="Export" />
      <Panel>
        <Text style={styles.note}>
          {workoutCount} workout{workoutCount === 1 ? '' : 's'} saved. The export has one row per set (date, exercise, set type, weight,
          reps, effort) and opens in Excel, Google Sheets or Numbers. Use Share, then save it to Notes, email or Files.
        </Text>
        <ActionButton title="Share workouts (CSV)" onPress={exportWorkouts} disabled={workoutCount === 0} />
        <View style={styles.gap} />
        <ActionButton title="Share weigh-ins (CSV)" variant="soft" onPress={exportWeights} />
      </Panel>
    </Screen>
  );
}

export default function ImportExportScreenGated() {
  return (
    <FocusGate>
      <ImportExportScreen />
    </FocusGate>
  );
}

const styles = themedStyles(() => ({
  tiles: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  row: { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  note: { color: '#858B99', fontSize: 12.5, lineHeight: 19, marginBottom: 14 },
  gap: { height: 10 },
  box: {
    minHeight: 120,
    maxHeight: 220,
    backgroundColor: glass.fillInset,
    borderColor: glass.edge,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    color: '#E5E7EB',
    fontSize: 12,
    marginBottom: 12,
    textAlignVertical: 'top',
  },
  error: { color: TONE.bad, fontSize: 13, lineHeight: 19, marginTop: 4 },
  checkedBox: { marginTop: 10, gap: 4 },
  checkedTitle: { color: TONE.good, fontSize: 14, fontWeight: '800', marginBottom: 10 },
}));
