import { useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Pressable } from '../components/ui/Haptic';

import { FocusGate } from '../components/ui/FocusGate';
import { Sparkline } from '../components/ui/charts';
import {
  ActionButton,
  Chip,
  EmptyNote,
  Panel,
  Screen,
  SectionTitle,
} from '../components/ui/kit';
import { glass } from '../constants/glassTheme';
import { palette, themedStyles } from '../constants/themes';
import {
  MEASURE_SITES,
  MeasureKey,
  MeasurementEntry,
  Sex,
  bmiCategory,
  bodyFatCategory,
  calcBmi,
  navyBodyFat,
  normalizeMeasurements,
  normalizeWeights,
  siteSeries,
} from '../lib/body';
import { dateKey, shortDate } from '../lib/dates';
import { confirmAction, notify } from '../lib/dialogs';
import { KEYS } from '../lib/keys';
import { makeId, readJSON, writeJSON } from '../lib/storage';

const fmt = (n: number) => String(Number(n.toFixed(1)));

const delta = (n: number) => `${n >= 0 ? '+' : '-'}${Math.abs(n).toFixed(1)}`;

function MeasurementsScreen() {
  const [entries, setEntries] = useState<MeasurementEntry[]>([]);
  const [draft, setDraft] = useState<Partial<Record<MeasureKey, string>>>({});
  const [saved, setSaved] = useState(false);

  // BMI / body fat calculator inputs (prefilled from the profile).
  const [sex, setSex] = useState<Sex | undefined>(undefined);
  const [heightText, setHeightText] = useState('');
  const [weightText, setWeightText] = useState('');

  const load = useCallback(async () => {
    const raw = await readJSON<unknown>(KEYS.measurements, []);
    setEntries(normalizeMeasurements(raw));

    const profile = await readJSON<Record<string, unknown> | null>(KEYS.profile, null);
    const weights = normalizeWeights(await readJSON<unknown>(KEYS.weight, []));
    const latestWeight = weights[weights.length - 1]?.weight;

    if (profile && typeof profile === 'object') {
      if (profile.sex === 'male' || profile.sex === 'female') {
        setSex((current) => current ?? (profile.sex as Sex));
      }
      const h = Number(profile.height);
      if (Number.isFinite(h) && h > 0) setHeightText((t) => t || String(h));
      const w = latestWeight ?? Number(profile.currentWeight);
      if (Number.isFinite(w) && w > 0) setWeightText((t) => t || String(w));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const rows = useMemo(
    () =>
      MEASURE_SITES.map((site) => {
        const series = siteSeries(entries, site.key);
        const latest = series[series.length - 1];
        const previous = series.length > 1 ? series[series.length - 2] : undefined;
        const first = series[0];

        return {
          site,
          series,
          latest: latest?.value,
          sinceLast: latest && previous ? latest.value - previous.value : null,
          sinceFirst: latest && first && series.length > 1 ? latest.value - first.value : null,
        };
      }),
    [entries],
  );

  const num = (text: string) => Number(text.replace(',', '.').trim());

  /** A value typed in "Log today", else the latest saved one. */
  const siteValue = (key: MeasureKey): number | undefined => {
    const typed = num(draft[key] ?? '');
    if (Number.isFinite(typed) && typed > 0) return typed;
    return rows.find((r) => r.site.key === key)?.latest;
  };

  const composition = useMemo(() => {
    const heightCm = num(heightText);
    const weightKg = num(weightText);
    const bmi = calcBmi(weightKg, heightCm);
    const neck = siteValue('neck');
    const waist = siteValue('waist');
    const hips = siteValue('hips');

    const bodyFat =
      sex && neck && waist
        ? navyBodyFat({ sex, heightCm, neckCm: neck, waistCm: waist, hipsCm: hips })
        : null;

    const missing: string[] = [];
    if (!sex) missing.push('sex');
    if (!neck) missing.push('neck');
    if (!waist) missing.push('waist');
    if (sex === 'female' && !hips) missing.push('hips');

    return { bmi, bodyFat, missing, leanKg: bodyFat !== null && weightKg > 0 ? weightKg * (1 - bodyFat / 100) : null };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sex, heightText, weightText, draft, rows]);

  const save = async () => {
    const values: Partial<Record<MeasureKey, number>> = {};
    const invalid: string[] = [];

    MEASURE_SITES.forEach((site) => {
      const text = (draft[site.key] ?? '').replace(',', '.').trim();
      if (!text) return;

      const n = Number(text);
      if (Number.isFinite(n) && n > 0 && n < 400) {
        values[site.key] = Math.round(n * 10) / 10;
      } else {
        invalid.push(site.label);
      }
    });

    if (invalid.length > 0) {
      notify('Check your numbers', `Use centimetres, like 38.5. Fix: ${invalid.join(', ')}.`);
      return;
    }

    if (Object.keys(values).length === 0) {
      notify('Nothing to save', 'Enter at least one measurement.');
      return;
    }

    const today = dateKey(new Date());
    const existing = entries.find((e) => e.date === today);

    const next = existing
      ? entries.map((e) =>
          e.date === today ? { ...e, values: { ...e.values, ...values } } : e,
        )
      : [...entries, { id: makeId(), date: today, values }];

    const ok = await writeJSON(KEYS.measurements, next);
    if (!ok) {
      notify('Could not save', 'Something went wrong saving to your device. Please try again.');
      return;
    }

    setEntries(normalizeMeasurements(next));
    setDraft({});
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const remove = (entry: MeasurementEntry) => {
    confirmAction(
      'Delete this entry?',
      `The measurements from ${shortDate(entry.date)} will be removed.`,
      'Delete',
      () => {
        const next = entries.filter((e) => e.id !== entry.id);
        setEntries(next);
        void writeJSON(KEYS.measurements, next);
      },
    );
  };

  const history = [...entries].reverse().slice(0, 12);

  return (
    <Screen
      title="Measurements"
      subtitle="The scale can't tell muscle from water. A tape measure can. Log monthly (or weekly) in centimetres."
    >
      <SectionTitle title="Log today" />
      <Panel>
        <View style={styles.inputGrid}>
          {rows.map(({ site, latest }) => (
            <View key={site.key} style={styles.inputCell}>
              <Text style={styles.inputLabel}>{site.label}</Text>
              <TextInput
                style={styles.input}
                value={draft[site.key] ?? ''}
                onChangeText={(text) => setDraft((d) => ({ ...d, [site.key]: text }))}
                placeholder={latest !== undefined ? fmt(latest) : 'cm'}
                placeholderTextColor="#6B7280"
                keyboardType="decimal-pad"
                maxLength={6}
                accessibilityLabel={`${site.label} in centimetres`}
              />
            </View>
          ))}
        </View>

        <Text style={styles.tip}>
          Measure relaxed, at the same spot and time of day each time. Last values show in grey.
        </Text>

        <ActionButton title={saved ? 'Saved ✓' : 'Save measurements'} onPress={save} />
      </Panel>

      <SectionTitle title="BMI & body fat" />
      <Panel>
        <Text style={styles.inputLabel}>SEX (FOR THE FORMULA)</Text>
        <View style={styles.chipRow}>
          <Chip label="Male" active={sex === 'male'} onPress={() => setSex('male')} />
          <Chip label="Female" active={sex === 'female'} onPress={() => setSex('female')} />
        </View>

        <View style={styles.inputGrid}>
          <View style={styles.inputCell}>
            <Text style={styles.inputLabel}>Height (cm)</Text>
            <TextInput
              style={styles.input}
              value={heightText}
              onChangeText={setHeightText}
              placeholder="175"
              placeholderTextColor="#6B7280"
              keyboardType="decimal-pad"
              maxLength={5}
              accessibilityLabel="Height in centimetres"
            />
          </View>
          <View style={styles.inputCell}>
            <Text style={styles.inputLabel}>Weight (kg)</Text>
            <TextInput
              style={styles.input}
              value={weightText}
              onChangeText={setWeightText}
              placeholder="70"
              placeholderTextColor="#6B7280"
              keyboardType="decimal-pad"
              maxLength={6}
              accessibilityLabel="Weight in kilograms"
            />
          </View>
        </View>

        <View style={styles.resultRow}>
          <View style={styles.resultCell}>
            <Text style={styles.resultValue}>
              {composition.bmi !== null ? composition.bmi.toFixed(1) : '--'}
            </Text>
            <Text style={styles.resultLabel}>BMI</Text>
            {composition.bmi !== null ? (
              <Text style={styles.resultSub}>{bmiCategory(composition.bmi)}</Text>
            ) : null}
          </View>
          <View style={styles.resultCell}>
            <Text style={styles.resultValue}>
              {composition.bodyFat !== null ? `${composition.bodyFat.toFixed(1)}%` : '--'}
            </Text>
            <Text style={styles.resultLabel}>Body fat</Text>
            {composition.bodyFat !== null && sex ? (
              <Text style={styles.resultSub}>{bodyFatCategory(composition.bodyFat, sex)}</Text>
            ) : null}
          </View>
          <View style={styles.resultCell}>
            <Text style={styles.resultValue}>
              {composition.leanKg !== null ? fmt(composition.leanKg) : '--'}
            </Text>
            <Text style={styles.resultLabel}>Lean mass kg</Text>
          </View>
        </View>

        <Text style={styles.tip}>
          {composition.bodyFat === null && composition.missing.length > 0
            ? `Body fat uses the US Navy tape method. Add your ${composition.missing.join(', ')} above (or from a saved entry) to see it. `
            : 'Body fat is an estimate from the US Navy tape method, usually within a few points. '}
          BMI ignores muscle, so it can read high for lifters.
        </Text>
      </Panel>

      <SectionTitle title="Trends" />
      <Panel>
        {entries.length === 0 ? (
          <EmptyNote>
            Nothing logged yet. Add your first measurements above and your trends will appear here.
          </EmptyNote>
        ) : (
          rows
            .filter((r) => r.latest !== undefined)
            .map((r, index) => (
              <View key={r.site.key} style={[styles.trendRow, index > 0 && styles.divider]}>
                <View style={styles.trendMain}>
                  <Text style={styles.trendName}>{r.site.label}</Text>
                  <Text style={styles.trendValue}>
                    {fmt(r.latest as number)}
                    <Text style={styles.unit}> cm</Text>
                  </Text>
                </View>

                <Sparkline values={r.series.map((p) => p.value)} width={84} height={30} />

                <View style={styles.trendDelta}>
                  {r.sinceLast !== null ? (
                    <Text style={styles.deltaMain}>{delta(r.sinceLast)}</Text>
                  ) : (
                    <Text style={styles.deltaMuted}>first entry</Text>
                  )}
                  {r.sinceFirst !== null && r.series.length > 2 ? (
                    <Text style={styles.deltaMuted}>{delta(r.sinceFirst)} overall</Text>
                  ) : null}
                </View>
              </View>
            ))
        )}
      </Panel>

      {history.length > 0 ? (
        <>
          <SectionTitle title="History" />
          <Panel>
            {history.map((entry, index) => (
              <View key={entry.id} style={[styles.historyRow, index > 0 && styles.divider]}>
                <View style={styles.historyMain}>
                  <Text style={styles.historyDate}>{shortDate(entry.date)}</Text>
                  <Text style={styles.historyValues}>
                    {MEASURE_SITES.filter((s) => entry.values[s.key] !== undefined)
                      .map((s) => `${s.label.replace(' (flexed)', '')} ${fmt(entry.values[s.key] as number)}`)
                      .join(' · ')}
                  </Text>
                </View>
                <Pressable
                  onPress={() => remove(entry)}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete entry from ${shortDate(entry.date)}`}
                  style={styles.delete}
                >
                  <Text style={styles.deleteText}>✕</Text>
                </Pressable>
              </View>
            ))}
          </Panel>
        </>
      ) : null}
    </Screen>
  );
}

export default function MeasurementsScreenGated() {
  return (
    <FocusGate>
      <MeasurementsScreen />
    </FocusGate>
  );
}

const styles = themedStyles(() => ({
  inputGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  inputCell: { flexBasis: '47%', flexGrow: 1 },
  inputLabel: { color: '#C3C7D1', fontSize: 12, fontWeight: '700', marginBottom: 6 },
  input: {
    backgroundColor: glass.fillInset,
    borderColor: glass.edge,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  tip: { color: '#858B99', fontSize: 12, lineHeight: 18, marginVertical: 14 },
  chipRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  resultRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  resultCell: { flex: 1, alignItems: 'center' },
  resultValue: { color: '#FFFFFF', fontSize: 24, fontWeight: '800' },
  resultLabel: { color: '#C3C7D1', fontSize: 12, fontWeight: '700', marginTop: 2 },
  resultSub: { color: palette.accent, fontSize: 12, fontWeight: '700', marginTop: 2 },

  divider: { borderTopWidth: 1, borderTopColor: glass.edge },
  trendRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  trendMain: { flex: 1 },
  trendName: { color: '#C3C7D1', fontSize: 12, fontWeight: '700' },
  trendValue: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', marginTop: 2 },
  unit: { color: '#858B99', fontSize: 12, fontWeight: '700' },
  trendDelta: { alignItems: 'flex-end', minWidth: 74 },
  deltaMain: { color: palette.accent, fontSize: 14, fontWeight: '800' },
  deltaMuted: { color: '#858B99', fontSize: 11, marginTop: 2 },

  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  historyMain: { flex: 1 },
  historyDate: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  historyValues: { color: '#858B99', fontSize: 12, lineHeight: 18, marginTop: 3 },
  delete: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: glass.danger,
  },
  deleteText: { color: '#FCA5A5', fontSize: 12, fontWeight: '900' },
}));
