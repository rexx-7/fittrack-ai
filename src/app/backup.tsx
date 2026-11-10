import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Share, Text, TextInput, View } from 'react-native';

import { FocusGate } from '../components/ui/FocusGate';
import { ActionButton, Panel, Screen, SectionTitle, TONE, Tile } from '../components/ui/kit';
import { glass } from '../constants/glassTheme';
import { themedStyles } from '../constants/themes';
import { ParsedBackup, buildBackup, parseBackup } from '../lib/backup';
import { parseData } from '../lib/data';
import { confirmAction, notify } from '../lib/dialogs';
import { APP_KEY_PREFIX, isBackupKey } from '../lib/keys';

type Summary = {
  itemCount: number;
  kb: number;
  workouts: number;
  weighIns: number;
  foodDays: number;
};

function summarize(stored: Record<string, string | null>, itemCount: number, chars: number): Summary {
  const data = parseData(stored);

  return {
    itemCount,
    kb: Math.max(1, Math.round(chars / 1024)),
    workouts: data.workouts.length,
    weighIns: data.weights.length,
    foodDays: Object.keys(data.food).length,
  };
}

function BackupScreen() {
  const [json, setJson] = useState('');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [showRaw, setShowRaw] = useState(false);

  const [pasted, setPasted] = useState('');
  const [checked, setChecked] = useState<ParsedBackup | null>(null);
  const [working, setWorking] = useState(false);

  const prepare = useCallback(async () => {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const appKeys = keys.filter(isBackupKey);
      const pairs = await AsyncStorage.multiGet(appKeys);

      const stored: Record<string, string | null> = {};
      pairs.forEach(([key, value]) => {
        stored[key] = value;
      });

      const built = buildBackup(stored);
      setJson(built.json);
      setSummary(summarize(stored, built.itemCount, built.json.length));
    } catch (error) {
      console.warn('Could not prepare backup:', error);
      notify('Could not read your data', 'Please try again.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void prepare();
    }, [prepare]),
  );

  const share = async () => {
    if (!json) return;

    try {
      await Share.share({ title: 'FitTrack AI backup', message: json });
    } catch {
      // Some platforms (and browsers) can't open a share sheet.
      setShowRaw(true);
      notify('Copy the backup text', 'Sharing isn\'t available here. Select and copy the text shown below instead.');
    }
  };

  const check = () => {
    setChecked(parseBackup(pasted));
  };

  const restore = () => {
    if (!checked || !checked.ok) return;
    const { data } = checked;

    confirmAction(
      'Restore this backup?',
      `This replaces the matching data on this device with the ${Object.keys(data).length} items from the backup. Anything not in the backup is kept.`,
      'Restore',
      async () => {
        setWorking(true);
        try {
          await AsyncStorage.multiSet(Object.entries(data));
          setPasted('');
          setChecked(null);
          await prepare();
          notify('Backup restored', 'Close and reopen the app so every screen picks up the restored data.');
        } catch (error) {
          console.warn('Restore failed:', error);
          notify('Restore failed', 'Nothing was lost, but the backup could not be written. Please try again.');
        } finally {
          setWorking(false);
        }
      },
      false,
    );
  };

  const eraseAll = () => {
    confirmAction(
      'Erase all data?',
      'This permanently deletes your workouts, meals, weight history, photos and settings from this device. It cannot be undone. Make a backup first if you might want it back.',
      'Erase everything',
      async () => {
        setWorking(true);
        try {
          const keys = await AsyncStorage.getAllKeys();
          await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(APP_KEY_PREFIX)));
          setChecked(null);
          await prepare();
          notify('All data erased', 'Close and reopen the app to start fresh.');
        } catch (error) {
          console.warn('Erase failed:', error);
          notify('Could not erase', 'Please try again.');
        } finally {
          setWorking(false);
        }
      },
    );
  };

  const preview = checked && checked.ok ? parseData(checked.data) : null;

  return (
    <Screen
      title="Backup & restore"
      subtitle="Your data lives only on this phone. Make a backup before you switch phones, reinstall the app, or clear its storage."
    >
      <SectionTitle title="Back up" />
      <Panel>
        {summary ? (
          <View style={styles.tiles}>
            <Tile value={String(summary.workouts)} label="Workouts" />
            <Tile value={String(summary.foodDays)} label="Days of food" />
            <Tile value={String(summary.weighIns)} label="Weigh-ins" />
          </View>
        ) : null}

        <Text style={styles.note}>
          {summary
            ? `${summary.itemCount} data sets · about ${summary.kb} KB. Progress photos are not included because they are large.`
            : 'Reading your data…'}
        </Text>

        <ActionButton title="Share backup" onPress={share} disabled={!json} />
        <View style={styles.gap} />
        <ActionButton
          title={showRaw ? 'Hide backup text' : 'Show backup text'}
          variant="soft"
          onPress={() => setShowRaw((v) => !v)}
          disabled={!json}
        />

        {showRaw ? (
          <TextInput
            style={[styles.box, styles.boxRaw]}
            value={json}
            multiline
            editable={false}
            selectTextOnFocus
            accessibilityLabel="Backup text"
          />
        ) : null}
      </Panel>

      <SectionTitle title="Restore" />
      <Panel>
        <Text style={styles.note}>
          Paste the full backup text below, check it, then restore. Share the backup to yourself (Notes, email or a messaging app) to keep a copy off this phone.
        </Text>

        <TextInput
          style={styles.box}
          value={pasted}
          onChangeText={(text) => {
            setPasted(text);
            setChecked(null);
          }}
          placeholder="Paste backup text here"
          placeholderTextColor="#6B7280"
          multiline
          autoCorrect={false}
          autoCapitalize="none"
          accessibilityLabel="Backup text to restore"
        />

        <ActionButton title="Check backup" variant="soft" onPress={check} disabled={!pasted.trim()} />

        {checked && !checked.ok ? <Text style={styles.error}>{checked.error}</Text> : null}

        {checked && checked.ok && preview ? (
          <View style={styles.checkedBox}>
            <Text style={styles.checkedTitle}>Backup looks good ✓</Text>
            <Text style={styles.note}>
              {checked.exportedAt
                ? `Made ${new Date(checked.exportedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}. `
                : ''}
              Contains {preview.workouts.length} workouts, {Object.keys(preview.food).length} days of food and {preview.weights.length} weigh-ins.
              {checked.ignored > 0 ? ` (${checked.ignored} unrelated entries skipped.)` : ''}
            </Text>
            <ActionButton title="Restore this backup" onPress={restore} disabled={working} />
          </View>
        ) : null}
      </Panel>

      <SectionTitle title="Start over" />
      <Panel>
        <Text style={styles.note}>
          Delete everything the app has saved on this device, including photos. Back up first if you might want it later.
        </Text>
        <ActionButton title="Erase all data" variant="danger" onPress={eraseAll} disabled={working} />
      </Panel>
    </Screen>
  );
}

export default function BackupScreenGated() {
  return (
    <FocusGate>
      <BackupScreen />
    </FocusGate>
  );
}

const styles = themedStyles(() => ({
  tiles: { flexDirection: 'row', gap: 10, marginBottom: 12 },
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
  boxRaw: { marginTop: 14, marginBottom: 0 },
  error: { color: TONE.bad, fontSize: 13, lineHeight: 19, marginTop: 12 },
  checkedBox: { marginTop: 14, gap: 4 },
  checkedTitle: { color: TONE.good, fontSize: 14, fontWeight: '800', marginBottom: 6 },
}));
