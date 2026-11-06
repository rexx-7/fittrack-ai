import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { useSteps } from '../../hooks/use-steps';
import { glass } from '../../constants/glassTheme';
import { palette, themedStyles } from '../../constants/themes';
import { estimateDistanceKm, estimateKcal, parseStepCount } from '../../services/steps';
import { GlassButton, GlassCard } from './Glass';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const CHART_HEIGHT = 56;
const QUICK_ADD = [500, 1000, 2000];

function formatSynced(date: Date | null): string {
  if (!date) return '';

  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return 'Synced just now';
  if (minutes === 1) return 'Synced 1 min ago';
  if (minutes < 60) return `Synced ${minutes} min ago`;

  return `Synced at ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

export function StepsCard() {
  const s = useSteps();
  const [typed, setTyped] = useState('');

  const pct = s.goal > 0 ? Math.min(1, s.today / s.goal) : 0;
  const remaining = Math.max(0, s.goal - s.today);
  const chartMax = Math.max(s.goal, ...s.week.map((d) => d.steps), 1);

  /* ---- not showing numbers yet ---- */

  if (s.status === 'loading') {
    return (
      <GlassCard style={styles.card}>
        <Text style={styles.muted}>Loading steps…</Text>
      </GlassCard>
    );
  }

  if (s.status === 'needs-connect' || s.status === 'denied') {
    const denied = s.status === 'denied';

    return (
      <GlassCard style={styles.card}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>Step counter</Text>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{s.sourceLabel}</Text>
          </View>
        </View>

        <Text style={styles.body}>
          {denied
            ? `Access to ${s.sourceLabel} was not granted. You can allow it in settings, then come back.`
            : `Connect ${s.sourceLabel} to count your steps, including the ones recorded by your smartwatch.`}
        </Text>

        {denied && s.note ? <Text style={styles.muted}>{s.note}</Text> : null}

        <GlassButton
          title={denied ? 'Open settings' : `Connect ${s.sourceLabel}`}
          onPress={denied ? s.openSettings : s.connect}
          style={styles.cta}
        />

        {denied ? (
          <>
            <Pressable onPress={s.connect} accessibilityRole="button">
              <Text style={styles.link}>Try again</Text>
            </Pressable>
            <Pressable onPress={() => s.useManual()} accessibilityRole="button">
              <Text style={styles.link}>Enter steps manually instead</Text>
            </Pressable>
          </>
        ) : null}
      </GlassCard>
    );
  }

  /* ---- numbers ---- */

  return (
    <GlassCard style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Today</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{s.sourceLabel}</Text>
        </View>
      </View>

      <Text style={styles.big}>
        {s.today.toLocaleString('en-IN')}
        <Text style={styles.muted}> / {s.goal.toLocaleString('en-IN')} steps</Text>
      </Text>

      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.round(pct * 100)}%` }]} />
      </View>

      <Text style={styles.body}>
        {remaining === 0
          ? 'Goal reached — great work! 🎉'
          : `${remaining.toLocaleString('en-IN')} steps to go.`}
      </Text>

      <Text style={styles.estimate}>
        ≈ {estimateDistanceKm(s.today).toFixed(1)} km · {Math.round(estimateKcal(s.today)).toLocaleString('en-IN')} kcal (estimates)
      </Text>

      {/* Last 7 days */}
      <View style={styles.chart}>
        {s.week.map((d, i) => {
          const isToday = i === s.week.length - 1;
          const hit = d.steps >= s.goal;
          const height = Math.max(4, Math.round((d.steps / chartMax) * CHART_HEIGHT));

          return (
            <View key={d.key} style={styles.chartCol}>
              <View style={styles.chartBarArea}>
                <View
                  style={[
                    styles.chartBar,
                    { height },
                    (isToday || hit) && styles.chartBarStrong,
                  ]}
                />
              </View>
              <Text style={[styles.chartLabel, isToday && styles.chartLabelToday]}>
                {DAY_LETTERS[new Date(d.ts).getDay()]}
              </Text>
            </View>
          );
        })}
      </View>

      {/* Manual entry — only when there's no health data to read */}
      {s.mode === 'manual' ? (
        <>
          <View style={styles.chipRow}>
            {QUICK_ADD.map((n) => (
              <Pressable
                key={n}
                onPress={() => s.addManual(n)}
                accessibilityRole="button"
                accessibilityLabel={`Add ${n} steps`}
                style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
              >
                <Text style={styles.chipText}>+{n.toLocaleString('en-IN')}</Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.setRow}>
            <TextInput
              value={typed}
              onChangeText={setTyped}
              keyboardType="number-pad"
              placeholder="Set today's total, e.g. 8234"
              placeholderTextColor="#777D8B"
              style={styles.setInput}
              returnKeyType="done"
            />
            <Pressable
              onPress={() => {
                const n = parseStepCount(typed);
                if (n === null) return;
                void s.setManual(n);
                setTyped('');
              }}
              accessibilityRole="button"
              accessibilityLabel="Set today's steps"
              style={({ pressed }) => [styles.setBtn, pressed && styles.pressed]}
            >
              <Text style={styles.chipText}>Set</Text>
            </Pressable>
          </View>

          {s.note ? <Text style={styles.note}>{s.note}</Text> : null}

          {s.preferManual ? (
            <Pressable onPress={s.useHealth} accessibilityRole="button">
              <Text style={styles.link}>Try connecting Apple Health again</Text>
            </Pressable>
          ) : null}
        </>
      ) : null}

      <View style={styles.footerRow}>
        <View style={styles.goalRow}>
          <Text style={styles.muted}>Daily goal</Text>

          <Pressable
            onPress={() => s.changeGoal(-1)}
            accessibilityRole="button"
            accessibilityLabel="Lower step goal"
            style={({ pressed }) => [styles.stepper, pressed && styles.pressed]}
          >
            <Text style={styles.stepperText}>−</Text>
          </Pressable>

          <Text style={styles.goalValue}>{s.goal.toLocaleString('en-IN')}</Text>

          <Pressable
            onPress={() => s.changeGoal(1)}
            accessibilityRole="button"
            accessibilityLabel="Raise step goal"
            style={({ pressed }) => [styles.stepper, pressed && styles.pressed]}
          >
            <Text style={styles.stepperText}>+</Text>
          </Pressable>
        </View>
      </View>

      {s.mode !== 'manual' && s.note ? <Text style={styles.note}>{s.note}</Text> : null}

      <Pressable onPress={s.refresh} accessibilityRole="button" accessibilityLabel="Sync steps now">
        <Text style={styles.synced}>
          {s.error ? `Couldn't sync — showing last numbers. Tap to retry.` : `${formatSynced(s.lastSynced)}  ·  Tap to sync`}
        </Text>
      </Pressable>
    </GlassCard>
  );
}

const styles = themedStyles(() => ({
  card: {
    marginBottom: 16,
    borderRadius: 24,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    color: '#C3C7D1',
    fontSize: 15,
    fontWeight: '700',
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: glass.tint,
    borderWidth: 1,
    borderColor: glass.tintEdge,
  },
  badgeText: {
    color: palette.accent,
    fontSize: 11,
    fontWeight: '700',
  },
  big: {
    marginTop: 14,
    color: '#FFFFFF',
    fontSize: 38,
    fontWeight: '800',
  },
  muted: {
    color: '#858B99',
    fontSize: 14,
    fontWeight: '500',
  },
  body: {
    marginTop: 10,
    color: '#C3C7D1',
    fontSize: 14,
    lineHeight: 20,
  },
  estimate: {
    marginTop: 4,
    color: '#858B99',
    fontSize: 12,
  },
  track: {
    marginTop: 14,
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: glass.track,
  },
  fill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: palette.accent,
  },
  chart: {
    marginTop: 18,
    flexDirection: 'row',
    gap: 6,
  },
  chartCol: {
    flex: 1,
    alignItems: 'center',
  },
  chartBarArea: {
    height: CHART_HEIGHT,
    width: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  chartBar: {
    width: '70%',
    borderRadius: 6,
    backgroundColor: palette.alpha(0.35),
  },
  chartBarStrong: {
    backgroundColor: palette.accent,
  },
  chartLabel: {
    marginTop: 6,
    color: '#858B99',
    fontSize: 11,
    fontWeight: '600',
  },
  chartLabelToday: {
    color: '#FFFFFF',
  },
  chipRow: {
    marginTop: 16,
    flexDirection: 'row',
    gap: 10,
  },
  chip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: glass.tint,
    borderWidth: 1,
    borderColor: glass.tintEdge,
  },
  chipText: {
    color: palette.accent,
    fontSize: 14,
    fontWeight: '700',
  },
  setRow: {
    marginTop: 12,
    flexDirection: 'row',
    gap: 10,
  },
  setInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    backgroundColor: glass.fillRaised,
    borderWidth: 1,
    borderColor: glass.tintEdge,
  },
  setBtn: {
    paddingHorizontal: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: glass.tint,
    borderWidth: 1,
    borderColor: glass.tintEdge,
  },
  note: {
    marginTop: 10,
    color: '#858B99',
    fontSize: 12,
    lineHeight: 17,
  },
  footerRow: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  goalRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  goalValue: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    minWidth: 62,
    textAlign: 'center',
  },
  stepper: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: glass.fillRaised,
    borderWidth: 1,
    borderColor: glass.edge,
  },
  stepperText: {
    color: palette.accent,
    fontSize: 18,
    fontWeight: '800',
  },
  synced: {
    marginTop: 12,
    color: '#858B99',
    fontSize: 11,
  },
  cta: {
    marginTop: 16,
  },
  link: {
    marginTop: 12,
    color: palette.accent,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
}));
