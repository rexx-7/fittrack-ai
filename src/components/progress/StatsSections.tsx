import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { glass } from '../../constants/glassTheme';
import { palette, themedStyles } from '../../constants/themes';
import { WeightPoint } from '../../lib/body';
import { formatDurationShort, shortDate } from '../../lib/dates';
import { Workout, exerciseKey, exerciseSessions } from '../../lib/fitness';
import { ROUTES } from '../../lib/nav';
import {
  HeatMode,
  STREAK_MILESTONES,
  activityGrid,
  compareVolume,
  effortStats,
  monthChallenges,
  recentWorkouts,
  strengthLevels,
  totals,
  weekStreak,
} from '../../lib/stats';
import { LineChart, useMeasuredWidth } from '../ui/charts';
import { Pressable, TouchableOpacity } from '../ui/Haptic';

const HEAT = ['rgba(255,255,255,0.07)', '#1F5F3A', '#2A8A4F', '#34B869', '#4ADE80'];
const GREEN = '#34D058';

export function SectionHeading({ title }: { title: string }) {
  return <Text style={styles.heading}>{title}</Text>;
}

function Segment<T extends string>({
  options,
  value,
  onChange,
}: {
  options: [T, string][];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.segment}>
      {options.map(([v, label]) => (
        <Pressable
          key={v}
          onPress={() => onChange(v)}
          style={[styles.segItem, value === v && styles.segActive]}
          accessibilityRole="button"
          accessibilityState={{ selected: value === v }}
        >
          <Text style={[styles.segText, value === v && styles.segTextActive]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const kg = (n: number) => `${Math.round(n).toLocaleString()} kg`;

/* -------------------------------- overview --------------------------------- */

export function StatsOverview({ workouts, weights }: { workouts: Workout[]; weights: WeightPoint[] }) {
  const router = useRouter();
  const [heat, setHeat] = useState<HeatMode>('time');
  const [open, setOpen] = useState(false);
  const [gridWidth, onGridLayout] = useMeasuredWidth(300);

  const t = useMemo(() => totals(workouts), [workouts]);
  const streak = useMemo(() => weekStreak(workouts), [workouts]);
  const challenges = useMemo(() => monthChallenges(workouts), [workouts]);
  const grid = useMemo(() => activityGrid(workouts, heat), [workouts, heat]);
  const recent = useMemo(() => recentWorkouts(workouts, 4), [workouts]);

  // Weight change over the last 30 days, from your weigh-ins.
  let weightChange = 0;
  if (weights.length >= 2) {
    const last = weights[weights.length - 1];
    const cutoff = Date.parse(last.date) - 30 * 86400000;
    const earlier = weights.find((w) => Date.parse(w.date) >= cutoff) ?? weights[0];
    weightChange = last.weight - earlier.weight;
  }

  const next = STREAK_MILESTONES.find((m) => m > streak.current) ?? STREAK_MILESTONES[STREAK_MILESTONES.length - 1];
  const done = challenges.filter((c) => c.value >= c.goal).length;
  const month = new Date().toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  const labelW = 26;
  const step = Math.max(5, (gridWidth - labelW) / 53);
  const cell = Math.max(3, step - 2);

  return (
    <>
      <View style={styles.card}>
        <View style={styles.tripleRow}>
          <View style={styles.tripleCell}>
            <Text style={styles.small}>Workouts</Text>
            <Text style={styles.big}>{t.workouts}</Text>
          </View>
          <View style={styles.tripleCell}>
            <Text style={styles.small}>This month</Text>
            <Text style={styles.big}>{t.thisMonth}</Text>
          </View>
          <View style={styles.tripleCell}>
            <Text style={styles.small}>Weight 30d</Text>
            <Text style={styles.big}>
              {weightChange > 0 ? '+' : ''}
              {weightChange.toFixed(weightChange === 0 ? 0 : 1)} kg
            </Text>
          </View>
        </View>
        <View style={styles.divider} />
        <Text style={styles.small}>Lifted in total</Text>
        <Text style={styles.huge}>{kg(t.volume)}</Text>
        <Text style={styles.sub}>
          {t.workouts} workouts · {t.sets} sets · {Math.round(t.seconds / 3600)} h
        </Text>
        {compareVolume(t.volume) ? <Text style={styles.sub}>{compareVolume(t.volume)}</Text> : null}
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.small}>Week streak</Text>
          <Text style={styles.small}>Best {streak.best}</Text>
        </View>
        <Text style={styles.streakValue}>🔥 {streak.current}</Text>
        <Text style={styles.sub}>Weeks in a row with at least one workout.</Text>
        <View style={styles.badges}>
          {STREAK_MILESTONES.map((m) => {
            const earned = streak.best >= m;
            return (
              <View key={m} style={[styles.badge, earned && styles.badgeOn]}>
                <Text style={[styles.badgeText, earned && styles.badgeTextOn]}>{m}</Text>
              </View>
            );
          })}
        </View>
        <View style={styles.rowBetween}>
          <Text style={styles.sub}>Next badge at {next} weeks</Text>
          <Text style={styles.sub}>
            {Math.min(streak.current, next)} / {next}
          </Text>
        </View>
        <View style={styles.track}>
          <View style={[styles.trackFill, { width: `${Math.min(100, (streak.current / next) * 100)}%`, backgroundColor: '#F59E0B' }]} />
        </View>
      </View>

      <Pressable onPress={() => setOpen((o) => !o)} style={styles.card} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={styles.small}>Challenges</Text>
            <Text style={styles.title}>
              {month} · {done} of {challenges.length} done
            </Text>
          </View>
          <Text style={styles.chev}>{open ? '⌃' : '⌄'}</Text>
        </View>
        {open
          ? challenges.map((c) => (
              <View key={c.title} style={styles.challenge}>
                <View style={styles.rowBetween}>
                  <Text style={styles.title}>{c.value >= c.goal ? '✓ ' : ''}{c.title}</Text>
                  <Text style={styles.sub}>
                    {Math.min(c.value, c.goal)} / {c.goal}
                  </Text>
                </View>
                <View style={styles.track}>
                  <View style={[styles.trackFill, { width: `${Math.min(100, (c.value / c.goal) * 100)}%`, backgroundColor: GREEN }]} />
                </View>
              </View>
            ))
          : null}
      </Pressable>

      <View style={styles.card}>
        <Text style={[styles.small, { marginBottom: 10 }]}>Activity (last 12 months)</Text>
        <Segment<HeatMode> options={[['time', 'Time'], ['volume', 'Volume']]} value={heat} onChange={setHeat} />
        <View onLayout={onGridLayout} style={styles.gridWrap}>
          <View style={{ height: 14 }}>
            {grid.months.map((m) => (
              <Text key={`${m.col}-${m.label}`} style={[styles.monthLabel, { left: labelW + m.col * step }]}>
                {m.label}
              </Text>
            ))}
          </View>
          <View style={{ flexDirection: 'row' }}>
            <View style={{ width: labelW }}>
              {['Mon', '', 'Wed', '', 'Fri', '', ''].map((d, i) => (
                <View key={i} style={{ height: step, justifyContent: 'center' }}>
                  <Text style={styles.dayLabel}>{d}</Text>
                </View>
              ))}
            </View>
            {grid.weeks.map((col, ci) => (
              <View key={ci} style={{ width: step }}>
                {col.map((d, ri) => (
                  <View
                    key={ri}
                    style={{
                      width: cell,
                      height: cell,
                      margin: (step - cell) / 2,
                      borderRadius: 2,
                      backgroundColor: d.future ? 'transparent' : HEAT[d.level],
                    }}
                  />
                ))}
              </View>
            ))}
          </View>
        </View>
        <View style={styles.heatLegend}>
          <Text style={styles.dayLabel}>Less {heat}</Text>
          {HEAT.map((c, i) => (
            <View key={i} style={[styles.legendBox, { backgroundColor: c }]} />
          ))}
          <Text style={styles.dayLabel}>More {heat}</Text>
        </View>
      </View>

      <View style={styles.rowBetween}>
        <Text style={styles.sectionLabel}>Recent workouts</Text>
        <TouchableOpacity onPress={() => router.navigate(ROUTES.history)} accessibilityRole="button">
          <Text style={styles.link}>All {t.workouts} ›</Text>
        </TouchableOpacity>
      </View>
      {recent.length === 0 ? (
        <Text style={styles.sub}>Finish a workout and it will show up here.</Text>
      ) : (
        <View style={styles.recentGrid}>
          {recent.map((r) => (
            <Pressable key={r.id} onPress={() => router.navigate(ROUTES.history)} style={styles.recent} accessibilityRole="button">
              <View style={styles.recentIcon}>
                <Text style={styles.recentIconText}>🏋️</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title} numberOfLines={1}>{r.title}</Text>
                <Text style={styles.sub} numberOfLines={2}>
                  {shortDate(r.dateKey)} · {formatDurationShort(r.seconds)} · {r.sets} sets · {kg(r.volume)}
                </Text>
              </View>
              {r.prs > 0 ? (
                <View style={styles.prChip}>
                  <Text style={styles.prText}>🏆 {r.prs} PR</Text>
                </View>
              ) : null}
            </Pressable>
          ))}
        </View>
      )}
    </>
  );
}

/* ---------------------------------- lifts ---------------------------------- */

type LiftRange = '1M' | '3M' | '1Y' | 'All';
const LIFT_DAYS: Record<LiftRange, number> = { '1M': 31, '3M': 92, '1Y': 366, All: Infinity };

export function LiftsSection({ workouts }: { workouts: Workout[] }) {
  const router = useRouter();
  const [range, setRange] = useState<LiftRange>('All');
  const [picked, setPicked] = useState<string | null>(null);

  const exercises = useMemo(() => {
    const map = new Map<string, { name: string; count: number }>();
    workouts.forEach((w) =>
      w.exercises.forEach((ex) => {
        if (!ex.sets.some((s) => s.completed && s.reps > 0 && s.kind !== 'warmup')) return;
        const cur = map.get(ex.key) ?? { name: ex.name, count: 0 };
        cur.count += 1;
        map.set(ex.key, cur);
      }),
    );
    return Array.from(map.entries())
      .map(([key, v]) => ({ key, ...v }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);
  }, [workouts]);

  const key = picked && exercises.some((e) => e.key === picked) ? picked : exercises[0]?.key ?? null;
  const sessions = useMemo(() => {
    if (!key) return [];
    const all = exerciseSessions(workouts, key);
    const cutoff = LIFT_DAYS[range] === Infinity ? 0 : Date.now() - LIFT_DAYS[range] * 86400000;
    return all.filter((s) => s.time >= cutoff);
  }, [workouts, key, range]);

  const rirFor = (workoutId: string): number | null => {
    const w = workouts.find((x) => x.id === workoutId);
    if (!w || !key) return null;
    const rated: number[] = [];
    w.exercises.forEach((ex) => {
      if (ex.key !== key) return;
      ex.sets.forEach((s) => s.completed && s.kind !== 'warmup' && s.effort && rated.push(10 - s.effort));
    });
    return rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length : null;
  };

  const best = sessions.reduce((m, s) => Math.max(m, s.topWeight), 0);
  const selectedName = exercises.find((e) => e.key === key)?.name ?? '';

  return (
    <View style={styles.card}>
      <Text style={[styles.small, { marginBottom: 10 }]}>Exercise progress</Text>
      {exercises.length === 0 ? (
        <Text style={styles.sub}>Log a workout and your lifts will be charted here.</Text>
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
            {exercises.map((e) => (
              <Pressable key={e.key} onPress={() => setPicked(e.key)} style={[styles.pill, key === e.key && styles.pillOn]} accessibilityRole="button">
                <Text style={[styles.pillText, key === e.key && styles.pillTextOn]} numberOfLines={1}>{e.name}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <Segment<LiftRange> options={[['1M', '1M'], ['3M', '3M'], ['1Y', '1Y'], ['All', 'All']]} value={range} onChange={setRange} />

          {sessions.length > 1 ? (
            <View style={{ marginTop: 12 }}>
              <LineChart
                series={[{ values: sessions.map((s) => s.topWeight), color: GREEN, dots: true, strokeWidth: 3 }]}
                xValues={sessions.map((s) => (s.time - sessions[0].time) / 86400000)}
                height={190}
                unit=" kg"
                startLabel={shortDate(sessions[0].dateKey)}
                endLabel={shortDate(sessions[sessions.length - 1].dateKey)}
              />
            </View>
          ) : (
            <Text style={[styles.sub, { marginTop: 12 }]}>Do this exercise on at least two days in this range to see a line.</Text>
          )}

          <Text style={styles.sub}>
            Best working weight per workout{best > 0 ? ` · Best: ${best} kg` : ''}. {selectedName}
          </Text>
          <Text style={[styles.sub, { marginTop: 2 }]}>
            The same weight at a lower RIR is progress the line alone does not show.
          </Text>

          <View style={{ marginTop: 8 }}>
            {[...sessions].reverse().slice(0, 6).map((s) => {
              const rir = rirFor(s.workoutId);
              return (
                <View key={s.workoutId} style={styles.sessionRow}>
                  <Text style={styles.sessionDate}>{shortDate(s.dateKey)}</Text>
                  <Text style={styles.sessionValue}>{s.topWeight}×{s.topWeightReps}</Text>
                  <Text style={styles.sessionRir}>{rir !== null ? `RIR ${rir.toFixed(rir % 1 === 0 ? 0 : 1)}` : ''}</Text>
                </View>
              );
            })}
          </View>

          <TouchableOpacity onPress={() => router.navigate(ROUTES.exerciseProgress)} style={styles.centerLink} accessibilityRole="button">
            <Text style={styles.link}>Full exercise history ›</Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );
}

/* ------------------------------ strength levels ----------------------------- */

export function StrengthLevels({ workouts, bodyKg }: { workouts: Workout[]; bodyKg: number }) {
  const rows = useMemo(() => strengthLevels(workouts, bodyKg), [workouts, bodyKg]);
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 5);

  return (
    <View style={styles.card}>
      <View style={styles.rowBetween}>
        <Text style={styles.small}>Strength levels</Text>
        <Text style={styles.link}>{bodyKg.toFixed(0)} kg body weight</Text>
      </View>
      {rows.length === 0 ? (
        <Text style={[styles.sub, { marginTop: 8 }]}>
          Log barbell bench press, squat, deadlift, overhead press or bent over row to see your level.
        </Text>
      ) : (
        shown.map((r) => (
          <View key={r.name} style={styles.levelRow}>
            <Text style={styles.levelName}>{r.name}</Text>
            <Text style={styles.levelValue}>
              {r.level} lifter · {r.ratio.toFixed(2)}×
            </Text>
          </View>
        ))
      )}
      {rows.length > 5 ? (
        <TouchableOpacity onPress={() => setAll((v) => !v)} style={styles.centerLink}>
          <Text style={styles.link}>{all ? 'Show less ⌃' : 'Show more ⌄'}</Text>
        </TouchableOpacity>
      ) : null}
      <Text style={styles.sub}>
        A rough guide: your best estimated 1RM divided by your body weight, compared with common ratios. Real standards depend on sex, age and technique.
      </Text>
    </View>
  );
}

/* ---------------------------------- effort --------------------------------- */

type EffortRange = '30d' | '90d' | '1Y' | 'All';
const EFFORT_DAYS: Record<EffortRange, number> = { '30d': 30, '90d': 90, '1Y': 365, All: Infinity };
const RIR_COLORS = ['#FACC15', '#CA8A04', '#A16207', '#854D0E', '#6B7280'];
const RIR_LABELS = ['RIR 0', 'RIR 1', 'RIR 2', 'RIR 3', 'RIR 4+'];

export function EffortSection({ workouts }: { workouts: Workout[] }) {
  const [range, setRange] = useState<EffortRange>('90d');
  const e = useMemo(() => effortStats(workouts, EFFORT_DAYS[range]), [workouts, range]);

  return (
    <View style={styles.card}>
      <Text style={[styles.small, { marginBottom: 10 }]}>Effort · how close to failure · estimated</Text>
      <Segment<EffortRange> options={[['30d', '30d'], ['90d', '90d'], ['1Y', '1Y'], ['All', 'All']]} value={range} onChange={setRange} />

      {e.rated === 0 ? (
        <Text style={[styles.sub, { marginTop: 12 }]}>
          No effort logged in this range yet. In the Workout tab, turn on RPE or RIR under "Effort per set" and add a number to your sets.
        </Text>
      ) : (
        <>
          <Text style={styles.huge}>
            {e.avgRir.toFixed(1)} <Text style={styles.unit}>RIR</Text>
          </Text>
          <Text style={styles.sub}>
            average effort · {Math.round(e.hardShare * 100)}% at RIR 3 or closer to failure · {e.rated} rated of {e.total} sets
          </Text>

          {e.weekly.length > 1 ? (
            <View style={{ marginTop: 12 }}>
              <Text style={styles.sub}>Week by week · ↑ Harder</Text>
              <LineChart
                series={[{ values: e.weekly.map((w) => w.rpe), color: '#FACC15', dots: true, strokeWidth: 3 }]}
                xValues={e.weekly.map((w) => (w.weekStart - e.weekly[0].weekStart) / 86400000)}
                height={170}
                decimals={1}
                unit=" RPE"
                startLabel={new Date(e.weekly[0].weekStart).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                endLabel={new Date(e.weekly[e.weekly.length - 1].weekStart).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
              />
            </View>
          ) : null}

          <Text style={[styles.sub, { marginTop: 12 }]}>Where the sets land</Text>
          <View style={styles.stack}>
            {e.buckets.map((n, i) => (n > 0 ? <View key={i} style={{ flex: n, backgroundColor: RIR_COLORS[i] }} /> : null))}
          </View>
          <View style={styles.stackLegend}>
            {e.buckets.map((n, i) => (
              <View key={i} style={styles.stackItem}>
                <View style={[styles.swatch, { backgroundColor: RIR_COLORS[i] }]} />
                <Text style={styles.sub}>
                  {RIR_LABELS[i]} · {n} · {Math.round((n / e.rated) * 100)}%
                </Text>
              </View>
            ))}
          </View>
          <Text style={styles.sub}>
            Most working sets near failure (RIR 0 to 1) means you are pushing hard. Half at the floor and half at the top often averages out to a healthy middle. RIR is 10 minus RPE.
          </Text>
        </>
      )}
    </View>
  );
}

const styles = themedStyles(() => ({
  heading: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', marginTop: 10, marginBottom: 12 },
  sectionLabel: { color: '#C3C7D1', fontSize: 14, fontWeight: '700' },
  card: {
    backgroundColor: glass.fill,
    ...glass.web,
    borderWidth: 1,
    borderColor: glass.edge,
    ...glass.lit,
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
  },
  small: { color: '#858B99', fontSize: 12, fontWeight: '600' },
  big: { color: '#FFFFFF', fontSize: 22, fontWeight: '900', marginTop: 4 },
  huge: { color: '#FFFFFF', fontSize: 30, fontWeight: '900', marginTop: 4 },
  unit: { color: '#9CA3AF', fontSize: 16, fontWeight: '700' },
  title: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  sub: { color: '#858B99', fontSize: 12, lineHeight: 18, marginTop: 4 },
  link: { color: GREEN, fontSize: 13, fontWeight: '700' },
  chev: { color: '#C3C7D1', fontSize: 20 },
  divider: { height: 1, backgroundColor: glass.edge, marginVertical: 12 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tripleRow: { flexDirection: 'row' },
  tripleCell: { flex: 1 },
  streakValue: { color: '#FFFFFF', fontSize: 34, fontWeight: '900', marginTop: 6 },
  badges: { flexDirection: 'row', gap: 8, marginVertical: 12 },
  badge: { flex: 1, height: 56, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.06)' },
  badgeOn: { backgroundColor: 'rgba(245,158,11,0.18)' },
  badgeText: { color: '#6B7280', fontSize: 16, fontWeight: '900' },
  badgeTextOn: { color: '#F59E0B' },
  track: { height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.09)', marginTop: 8, overflow: 'hidden' },
  trackFill: { height: '100%', borderRadius: 4 },
  challenge: { marginTop: 14 },
  segment: { flexDirection: 'row', padding: 3, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.07)' },
  segItem: { flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center' },
  segActive: { backgroundColor: 'rgba(255,255,255,0.22)' },
  segText: { color: '#9CA3AF', fontSize: 13, fontWeight: '700' },
  segTextActive: { color: '#FFFFFF' },
  gridWrap: { marginTop: 14 },
  monthLabel: { position: 'absolute', top: 0, color: '#858B99', fontSize: 9 },
  dayLabel: { color: '#858B99', fontSize: 9 },
  heatLegend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 8 },
  legendBox: { width: 10, height: 10, borderRadius: 2 },
  recentGrid: { gap: 10, marginTop: 10, marginBottom: 14 },
  recent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: glass.fill,
    borderWidth: 1,
    borderColor: glass.edge,
  },
  recentIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(52,208,88,0.2)' },
  recentIconText: { fontSize: 18 },
  prChip: { paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8, backgroundColor: 'rgba(250,204,21,0.16)' },
  prText: { color: '#FACC15', fontSize: 11, fontWeight: '800' },
  pill: { paddingVertical: 8, paddingHorizontal: 13, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.08)', maxWidth: 220 },
  pillOn: { backgroundColor: palette.alpha(0.22) },
  pillText: { color: '#C3C7D1', fontSize: 12.5, fontWeight: '700' },
  pillTextOn: { color: palette.accent },
  sessionRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderTopWidth: 1, borderTopColor: glass.edge },
  sessionDate: { flex: 1, color: '#9CA3AF', fontSize: 13 },
  sessionValue: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', width: 90, textAlign: 'right' },
  sessionRir: { color: '#FACC15', fontSize: 12, width: 62, textAlign: 'right' },
  centerLink: { alignSelf: 'center', paddingVertical: 12 },
  levelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 11, borderTopWidth: 1, borderTopColor: glass.edge, marginTop: 4 },
  levelName: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', flex: 1 },
  levelValue: { color: '#C3C7D1', fontSize: 12.5, fontWeight: '700' },
  stack: { flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', marginTop: 8, backgroundColor: 'rgba(255,255,255,0.07)' },
  stackLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10 },
  stackItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 5 },
}));
