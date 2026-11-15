import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { GestureResponderEvent, Modal, ScrollView, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { glass } from '../../constants/glassTheme';
import { palette, themedStyles } from '../../constants/themes';
import { Workout, normalizeHistory } from '../../lib/fitness';
import { BODY, BODY_VIEWBOX } from '../../lib/bodyShapes';
import { haptic } from '../../lib/haptics';
import { KEYS } from '../../lib/keys';
import {
  DEFAULT_RANGES,
  FINE_MUSCLES,
  FineMuscle,
  Period,
  Range,
  SetFilter,
  exercisesFor,
  fatigueLabel,
  fatigueNow,
  level,
  periodBounds,
  plannedExercisesFor,
  plannedSets,
  setsBetween,
  strengthBetween,
} from '../../lib/muscles';
import { Pressable, TouchableOpacity } from '../ui/Haptic';

type Tab = 'sets' | 'fatigue' | 'strength';
type Mode = 'completed' | 'planned';

const DAY = 86400000;
const BAR_MAX = 22;

const LEVEL_COLORS: Record<Tab, string[]> = {
  sets: ['#3C3C40', '#2F5D3F', '#2E7D4A', '#2FA35A', '#34D058'],
  fatigue: ['#3C3C40', '#5B4A2A', '#A8742A', '#D9822B', '#EF4444'],
  strength: ['#3C3C40', '#2B4A6B', '#2D6EA3', '#2F93D1', '#38BDF8'],
};

const FILTER_LABEL: Record<SetFilter, string> = {
  overview: 'All sets',
  body: 'Bodyweight',
  lifts: 'Weighted',
  effort: 'Hard sets',
};

/** Order shown first; the rest appear under "Show more". */
const ROW_ORDER: FineMuscle[] = [
  'Chest', 'Quads', 'Biceps', 'Glutes', 'Lats', 'Shoulders', 'Triceps',
  'Hamstrings', 'Upper back', 'Abs', 'Calves', 'Lower back', 'Forearms',
];

/* ------------------------------ body figure ------------------------------- */

const SKIN = '#29292C';
const DETAIL = '#333336';
const GAP = '#15161A';

export type Fills = Record<FineMuscle, string>;

/* Touch handling: the figure is one touchable area and the tap is matched to a
   muscle here, so it behaves the same on phones and on web. */
type Poly = number[][];
const polyCache: Record<string, Poly[]> = {};

/** Muscle outline (M/C/Z path text) as lists of points. */
function polysOf(view: 'front' | 'back', m: FineMuscle): Poly[] {
  const key = `${view}:${m}`;
  if (polyCache[key]) return polyCache[key];
  const out: Poly[] = [];
  (BODY[view].muscles[m] ?? '').split('M').filter(Boolean).forEach((part) => {
    const n = part.replace(/Z/g, '').split(/[C\s]+/).filter(Boolean).map(Number);
    if (n.length < 8) return;
    const pts: Poly = [[n[0], n[1]]];
    let [x0, y0] = [n[0], n[1]];
    for (let i = 2; i + 5 < n.length; i += 6) {
      const [x1, y1, x2, y2, x3, y3] = n.slice(i, i + 6);
      for (let t = 1; t <= 8; t++) {
        const u = t / 8;
        const a = (1 - u) ** 3, b = 3 * (1 - u) ** 2 * u, c = 3 * (1 - u) * u * u, d = u ** 3;
        pts.push([a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3]);
      }
      [x0, y0] = [x3, y3];
    }
    out.push(pts);
  });
  polyCache[key] = out;
  return out;
}

function inside(poly: Poly, x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** The muscle under a point in figure units (top-most first), or the closest one within a few units. */
function muscleAt(view: 'front' | 'back', x: number, y: number, selected: FineMuscle | null): FineMuscle | null {
  const order = [...(selected ? [selected] : []), ...[...FINE_MUSCLES].reverse().filter((m) => m !== selected)];
  for (const m of order) {
    if (polysOf(view, m).some((poly) => inside(poly, x, y))) return m;
  }
  let best: FineMuscle | null = null;
  let bestD = 25;
  for (const m of FINE_MUSCLES) {
    for (const poly of polysOf(view, m)) {
      for (const [px, py] of poly) {
        const d = (px - x) ** 2 + (py - y) ** 2;
        if (d < bestD) { bestD = d; best = m; }
      }
    }
  }
  return best;
}

/**
 * One anatomical body (front or back). Every muscle is a single path covering
 * both sides of the body, so touching either side selects the whole muscle.
 * The chosen muscle gets a white outline and is drawn last so the outline is
 * never hidden by its neighbours.
 */
export const BodyFigure = React.memo(function BodyFigure({
  view,
  fills,
  selected,
  onSelect,
}: {
  view: 'front' | 'back';
  fills: Fills;
  selected: FineMuscle | null;
  onSelect: (m: FineMuscle) => void;
}) {
  const shapes = BODY[view];
  const [size, setSize] = useState({ w: 0, h: 0 });
  const muscles = FINE_MUSCLES.filter((m) => shapes.muscles[m]);
  const chosen = selected ? shapes.muscles[selected] : undefined;

  const tap = (e: GestureResponderEvent) => {
    if (!size.w || !size.h) return;
    const { locationX, locationY } = e.nativeEvent;
    const m = muscleAt(view, (locationX / size.w) * 200, (locationY / size.h) * 410, selected);
    if (m) onSelect(m);
  };

  return (
    <Pressable
      haptic="none"
      onPress={tap}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      style={{ width: '100%', height: '100%' }}
      accessibilityRole="button"
      accessibilityLabel={view === 'front' ? 'Front of body. Tap a muscle.' : 'Back of body. Tap a muscle.'}
    >
      <View pointerEvents="none" style={{ width: '100%', height: '100%' }}>
        <Svg width="100%" height="100%" viewBox={BODY_VIEWBOX}>
          <Path d={shapes.silhouette} fill={SKIN} stroke={SKIN} strokeWidth={3.6} strokeLinejoin="round" />
          <Path d={shapes.lines} fill="none" stroke={SKIN} strokeWidth={2.6} strokeLinecap="round" />
          <Path d={shapes.detail} fill={DETAIL} stroke={GAP} strokeWidth={0.9} strokeLinejoin="round" />
          {muscles
            .filter((m) => m !== selected)
            .map((m) => (
              <Path key={m} d={shapes.muscles[m]} fill={fills[m]} stroke={GAP} strokeWidth={0.9} strokeLinejoin="round" />
            ))}
          {chosen && selected ? (
            <>
              <Path d={chosen} fill="none" stroke="#FFFFFF" strokeWidth={4} strokeLinejoin="round" />
              <Path d={chosen} fill={fills[selected]} stroke={GAP} strokeWidth={0.9} strokeLinejoin="round" />
            </>
          ) : null}
        </Svg>
      </View>
    </Pressable>
  );
});

/* --------------------------------- card ----------------------------------- */

type Metric = {
  lvl: number;
  value: string;
  unit: string;
  fill: number;
  band: [number, number] | null;
  tick: number | null;
};

export function MusclesCard() {
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [sessions, setSessions] = useState<unknown>(null);
  const [ranges, setRanges] = useState<Record<FineMuscle, Range>>(DEFAULT_RANGES);
  const [tab, setTab] = useState<Tab>('sets');
  const [mode, setMode] = useState<Mode>('completed');
  const [filter, setFilter] = useState<SetFilter>('lifts');
  const [period, setPeriod] = useState<Period>('week');
  const [offset, setOffset] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [selected, setSelected] = useState<FineMuscle>('Chest');
  const [showAll, setShowAll] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [editing, setEditing] = useState(false);
  const [listing, setListing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        try {
          const [h, s, r] = await Promise.all([
            AsyncStorage.getItem(KEYS.history),
            AsyncStorage.getItem(KEYS.sessions),
            AsyncStorage.getItem(KEYS.muscleRanges),
          ]);
          if (!alive) return;
          setWorkouts(normalizeHistory(h ? JSON.parse(h) : []));
          setSessions(s ? JSON.parse(s) : null);
          if (r) {
            const saved = JSON.parse(r) as Record<string, Range>;
            const merged = { ...DEFAULT_RANGES };
            FINE_MUSCLES.forEach((m) => {
              const v = saved[m];
              if (Array.isArray(v) && v.length === 2 && v[0] >= 0 && v[1] >= v[0]) merged[m] = [v[0], v[1]];
            });
            setRanges(merged);
          }
        } catch {
          // Leave the card empty.
        }
      })();
      return () => {
        alive = false;
      };
    }, []),
  );

  const bounds = useMemo(() => periodBounds(period, offset), [period, offset]);
  const scale = bounds.days / 7;
  const isCurrent = offset === 0;
  const colors = LEVEL_COLORS[tab];

  const sets = useMemo(() => setsBetween(workouts, bounds.start, bounds.end, filter), [workouts, bounds, filter]);
  const fatigue = useMemo(() => fatigueNow(workouts, filter), [workouts, filter]);
  const strength = useMemo(() => strengthBetween(workouts, bounds.start, bounds.end, filter), [workouts, bounds, filter]);
  const planned = useMemo(() => (sessions ? plannedSets(sessions) : null), [sessions]);
  const hasPlan = !!planned && FINE_MUSCLES.some((m) => planned[m] > 0);

  /** Target range for the shown period (the saved ranges are per week). */
  const rangeOf = useCallback(
    (m: FineMuscle): Range => [Math.round(ranges[m][0] * scale), Math.round(ranges[m][1] * scale)],
    [ranges, scale],
  );

  const metric = (m: FineMuscle): Metric => {
    if (tab === 'sets') {
      const [lo, hi] = rangeOf(m);
      const done = sets[m];
      const plan = planned ? Math.round(planned[m] * scale) : 0;
      const n = mode === 'planned' ? plan : done;
      const max = Math.max(Math.round(BAR_MAX * scale), hi, done, plan);
      return {
        lvl: level(n, hi),
        value: String(n),
        unit: ` / ${lo}–${hi}`,
        fill: n / max,
        band: [lo / max, hi / max],
        tick: mode === 'completed' && isCurrent && plan > 0 ? Math.min(1, plan / max) : null,
      };
    }
    if (tab === 'fatigue') {
      const f = fatigue[m].fatigue;
      return { lvl: level(f, 1), value: `${Math.round(f * 100)}%`, unit: ` ${fatigueLabel(f)}`, fill: f, band: null, tick: null };
    }
    const { week, best } = strength[m];
    const pct = best > 0 ? week / best : 0;
    return {
      lvl: week > 0 ? level(pct, 1) : 0,
      value: week > 0 ? String(Math.round(week)) : '—',
      unit: week > 0 ? ' kg' : '',
      fill: pct,
      band: null,
      tick: null,
    };
  };

  const fills = useMemo(() => {
    const out = {} as Fills;
    FINE_MUSCLES.forEach((m) => {
      out[m] = colors[metric(m).lvl];
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, mode, sets, fatigue, strength, planned, ranges, scale, isCurrent]);

  const select = useCallback((m: FineMuscle) => {
    setSelected((cur) => {
      if (cur !== m) haptic.light();
      return m;
    });
  }, []);

  const exercises = useMemo(() => {
    if (!listing) return [];
    if (tab === 'sets' && mode === 'planned') {
      return plannedExercisesFor(sessions, selected).map((e) => ({ name: e.name, detail: `${e.sets} sets a week` }));
    }
    const from = tab === 'fatigue' ? Date.now() - 7 * DAY : bounds.start;
    const to = tab === 'fatigue' ? Date.now() + 1 : bounds.end;
    return exercisesFor(workouts, selected, from, to, filter).map((e) => ({
      name: e.name,
      detail: `${e.sets} ${e.sets === 1 ? 'set' : 'sets'} · ${e.topWeight > 0 ? `${e.topWeight} kg × ${e.topReps}` : `${e.topReps} reps`}`,
    }));
  }, [listing, tab, mode, sessions, selected, bounds, workouts, filter]);

  const noData = workouts.length === 0;
  const effortNote = filter === 'effort' && tab !== 'fatigue';
  const planNote = tab === 'sets' && mode === 'planned' && !hasPlan;
  const dropLabel = tab === 'fatigue' ? FILTER_LABEL[filter] : period === 'week' ? 'Week' : 'Month';
  const rows = showMore ? ROW_ORDER : ROW_ORDER.slice(0, 5);

  const saveRange = (m: FineMuscle, which: 0 | 1, text: string) => {
    const n = Math.max(0, Math.min(60, parseInt(text.replace(/\D/g, ''), 10) || 0));
    const cur = ranges[m];
    const next: Range = which === 0 ? [n, Math.max(n, cur[1])] : [Math.min(cur[0], n), n];
    const all = { ...ranges, [m]: next };
    setRanges(all);
    void AsyncStorage.setItem(KEYS.muscleRanges, JSON.stringify(all));
  };

  const resetRanges = () => {
    setRanges(DEFAULT_RANGES);
    void AsyncStorage.removeItem(KEYS.muscleRanges);
  };

  const changePeriod = (p: Period) => {
    setPeriod(p);
    setOffset(0);
  };

  /** The bar, with its target band and planned tick, for one muscle. */
  const track = (m: FineMuscle) => {
    const v = metric(m);
    return (
      <View style={styles.track}>
        {v.band ? (
          <View style={[styles.band, { left: `${v.band[0] * 100}%`, width: `${(v.band[1] - v.band[0]) * 100}%` }]} />
        ) : null}
        <View style={[styles.fillBar, { width: `${Math.max(0, Math.min(1, v.fill)) * 100}%`, backgroundColor: colors[4] }]} />
        {v.tick !== null ? <View style={[styles.planTick, { left: `${v.tick * 100}%` }]} /> : null}
      </View>
    );
  };

  const detail = metric(selected);

  return (
    <View style={styles.card}>
      <Text style={styles.cardLabel}>Muscles</Text>

      <View style={styles.segment}>
        {(['sets', 'fatigue', 'strength'] as Tab[]).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={[styles.segItem, tab === t && styles.segActive]} accessibilityRole="button" accessibilityState={{ selected: tab === t }}>
            <Text style={[styles.segText, tab === t && styles.segTextActive]}>{t === 'sets' ? 'Sets' : t === 'fatigue' ? 'Fatigue' : 'Strength'}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.controls}>
        {tab === 'sets' ? (
          <View style={[styles.segment, styles.controlSegment]}>
            {([['completed', 'Completed'], ['planned', 'Planned']] as [Mode, string][]).map(([k, label]) => (
              <Pressable key={k} onPress={() => setMode(k)} style={[styles.segItem, mode === k && styles.segActive]} accessibilityRole="button" accessibilityState={{ selected: mode === k }}>
                <Text style={[styles.segText, mode === k && styles.segTextActive]}>{label}</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={styles.controlSegment} />
        )}
        <TouchableOpacity onPress={() => setMenuOpen((v) => !v)} style={styles.dropBtn} accessibilityRole="button" accessibilityLabel="Change period and which sets count">
          <Text style={styles.dropText}>{dropLabel}</Text>
          <Text style={styles.dropChev}>{menuOpen ? '⌃' : '⌄'}</Text>
        </TouchableOpacity>
      </View>

      {menuOpen ? (
        <View style={styles.menu}>
          {tab !== 'fatigue' ? (
            <>
              <Text style={styles.menuLabel}>Period</Text>
              <View style={styles.chips}>
                {(['week', 'month'] as Period[]).map((p) => (
                  <Pressable key={p} onPress={() => changePeriod(p)} style={[styles.chip, period === p && styles.chipActive]} accessibilityRole="button" accessibilityState={{ selected: period === p }}>
                    <Text style={[styles.chipText, period === p && styles.chipTextActive]}>{p === 'week' ? 'Week' : 'Month'}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
          <Text style={styles.menuLabel}>Sets counted</Text>
          <View style={styles.chips}>
            {(['lifts', 'body', 'overview', 'effort'] as SetFilter[]).map((f) => (
              <Pressable key={f} onPress={() => setFilter(f)} style={[styles.chip, filter === f && styles.chipActive]} accessibilityRole="button" accessibilityState={{ selected: filter === f }}>
                <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>{FILTER_LABEL[f]}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {tab !== 'fatigue' ? (
        <View style={styles.weekRow}>
          <TouchableOpacity onPress={() => setOffset((o) => o - 1)} hitSlop={12} accessibilityLabel={period === 'week' ? 'Previous week' : 'Previous month'}>
            <Text style={styles.chev}>‹</Text>
          </TouchableOpacity>
          <Text style={styles.weekText}>{bounds.label}</Text>
          <TouchableOpacity onPress={() => setOffset((o) => Math.min(0, o + 1))} disabled={isCurrent} hitSlop={12} accessibilityLabel={period === 'week' ? 'Next week' : 'Next month'}>
            <Text style={[styles.chev, isCurrent && { opacity: 0.25 }]}>›</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <Text style={styles.weekText}>Right now</Text>
      )}

      <View style={styles.figures}>
        <View style={styles.figure}>
          <BodyFigure view="front" fills={fills} selected={selected} onSelect={select} />
        </View>
        <View style={styles.figure}>
          <BodyFigure view="back" fills={fills} selected={selected} onSelect={select} />
        </View>
      </View>

      <View style={styles.legend}>
        <Text style={styles.hint}>Tap a muscle</Text>
        <Text style={styles.legendText}>Less</Text>
        {colors.map((c, i) => (
          <View key={i} style={[styles.legendBox, { backgroundColor: c }]} />
        ))}
        <Text style={styles.legendText}>More</Text>
      </View>

      {noData ? <Text style={styles.empty}>Log a workout and your muscles will fill in here.</Text> : null}
      {effortNote ? <Text style={styles.empty}>Hard sets are sets logged at RPE 8 or harder. Turn on RPE or RIR in the Workout tab to log it.</Text> : null}
      {planNote ? <Text style={styles.empty}>Add exercises to your days in the Workout tab and your plan will show here.</Text> : null}

      <View style={styles.detail}>
        <Text style={styles.detailName} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{selected}</Text>
        {track(selected)}
        <Text style={styles.detailValue} numberOfLines={1}>
          <Text style={styles.rowValueStrong}>{detail.value}</Text>
          <Text style={styles.rowUnit}>{detail.unit}</Text>
        </Text>
      </View>

      <View style={styles.exerciseRow}>
        <TouchableOpacity onPress={() => setListing(true)} style={styles.pill} accessibilityRole="button" accessibilityLabel={`Exercises for ${selected}`}>
          <Text style={styles.pillText}>Exercises ›</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.footer}>
        {tab === 'sets' ? (
          <View style={styles.footerLegend}>
            <View style={styles.bandSwatch} />
            <Text style={styles.footerText}>Target range</Text>
            {mode === 'completed' ? (
              <>
                <View style={styles.tickSwatch} />
                <Text style={styles.footerText}>Planned</Text>
              </>
            ) : null}
          </View>
        ) : (
          <Text style={[styles.footerText, { flex: 1 }]}>{tab === 'fatigue' ? 'Estimated from your recent sets' : 'Best estimated 1RM vs your all-time best'}</Text>
        )}
        {tab === 'sets' ? (
          <TouchableOpacity onPress={() => setEditing(true)} accessibilityRole="button" style={styles.rangesWrap}>
            <Text style={styles.rangesBtn}>⚙ Ranges</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <TouchableOpacity onPress={() => setShowAll((v) => !v)} style={styles.more} accessibilityRole="button">
        <Text style={styles.moreText}>{showAll ? 'Hide all muscles ⌃' : 'All muscles ⌄'}</Text>
      </TouchableOpacity>

      {showAll ? (
        <View>
          {rows.map((m) => {
            const v = metric(m);
            return (
              <Pressable key={m} onPress={() => select(m)} style={[styles.row, selected === m && styles.rowSelected]} accessibilityRole="button" accessibilityState={{ selected: selected === m }}>
                <Text style={styles.rowName}>{m}</Text>
                {track(m)}
                <Text style={styles.rowValue}>
                  <Text style={styles.rowValueStrong}>{v.value}</Text>
                  <Text style={styles.rowUnit}>{v.unit}</Text>
                </Text>
              </Pressable>
            );
          })}
          <TouchableOpacity onPress={() => setShowMore((v) => !v)} style={styles.more} accessibilityRole="button">
            <Text style={styles.moreText}>{showMore ? 'Show less ⌃' : 'Show more ⌄'}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <Text style={styles.note}>
        Each exercise counts for its main muscle. Warm-up sets are not counted. Fatigue and set ranges are general rules of thumb, not a measurement of your body.
      </Text>

      <Modal visible={listing} transparent animationType="fade" onRequestClose={() => setListing(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{selected}</Text>
              <TouchableOpacity onPress={() => setListing(false)} accessibilityLabel="Close">
                <Text style={styles.moreText}>Done</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.note}>
              {tab === 'sets' && mode === 'planned' ? 'Planned in your weekly split' : tab === 'fatigue' ? 'Trained in the last 7 days' : bounds.label}
            </Text>
            <ScrollView showsVerticalScrollIndicator={false} style={{ marginTop: 6 }}>
              {exercises.length === 0 ? (
                <Text style={styles.empty}>No exercises for this muscle yet.</Text>
              ) : (
                exercises.map((e) => (
                  <View key={e.name} style={styles.exItem}>
                    <Text style={styles.exName} numberOfLines={2}>{e.name}</Text>
                    <Text style={styles.exDetail}>{e.detail}</Text>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={editing} transparent animationType="fade" onRequestClose={() => setEditing(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Weekly set ranges</Text>
              <TouchableOpacity onPress={() => setEditing(false)} accessibilityLabel="Close">
                <Text style={styles.moreText}>Done</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.note}>Sets per week you aim for each muscle. The green band in the bars follows these, scaled up in the month view.</Text>
            <ScrollView showsVerticalScrollIndicator={false}>
              {ROW_ORDER.map((m) => (
                <View key={m} style={styles.editRow}>
                  <Text style={styles.rowName}>{m}</Text>
                  <TextInput style={styles.editInput} value={String(ranges[m][0])} onChangeText={(t) => saveRange(m, 0, t)} keyboardType="number-pad" maxLength={2} selectTextOnFocus />
                  <Text style={styles.rowUnit}>to</Text>
                  <TextInput style={styles.editInput} value={String(ranges[m][1])} onChangeText={(t) => saveRange(m, 1, t)} keyboardType="number-pad" maxLength={2} selectTextOnFocus />
                </View>
              ))}
            </ScrollView>
            <TouchableOpacity onPress={resetRanges} style={styles.reset} accessibilityRole="button">
              <Text style={styles.resetText}>Reset to defaults</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = themedStyles(() => ({
  card: {
    backgroundColor: glass.fill,
    ...glass.web,
    borderWidth: 1,
    borderColor: glass.edge,
    ...glass.lit,
    borderRadius: 22,
    padding: 14,
    marginBottom: 18,
  },
  cardLabel: { color: '#C3C7D1', fontSize: 13, fontWeight: '700', marginBottom: 10 },
  segment: { flexDirection: 'row', padding: 3, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.07)' },
  segItem: { flex: 1, paddingVertical: 9, borderRadius: 10, alignItems: 'center' },
  segActive: { backgroundColor: 'rgba(255,255,255,0.22)' },
  segText: { color: '#9CA3AF', fontSize: 13, fontWeight: '700' },
  segTextActive: { color: '#FFFFFF' },
  weekRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  weekText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', textAlign: 'center', marginTop: 2 },
  chev: { color: '#C3C7D1', fontSize: 26, paddingHorizontal: 8, lineHeight: 28 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 10 },
  hint: { flex: 1, color: '#858B99', fontSize: 11.5 },
  legendText: { color: '#858B99', fontSize: 11 },
  legendBox: { width: 12, height: 10, borderRadius: 2 },
  empty: { color: '#858B99', fontSize: 12, lineHeight: 18, marginVertical: 6 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderTopWidth: 1, borderTopColor: glass.edge, gap: 10 },
  rowName: { color: '#FFFFFF', fontSize: 15, width: 92 },
  track: { flex: 1, height: 12, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.09)', justifyContent: 'center' },
  band: { position: 'absolute', top: 0, bottom: 0, backgroundColor: 'rgba(52,208,88,0.32)', borderRadius: 3 },
  fillBar: { position: 'absolute', left: 0, top: 2, bottom: 2, borderRadius: 3 },
  planTick: { position: 'absolute', top: -5, width: 3, height: 22, borderRadius: 1.5, backgroundColor: '#FFFFFF' },
  rowValue: { width: 104, textAlign: 'right' },
  rowValueStrong: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  rowUnit: { color: '#858B99', fontSize: 15 },
  more: { alignSelf: 'center', paddingVertical: 14 },
  moreText: { color: palette.accent, fontSize: 14, fontWeight: '700' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  footerLegend: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  footerText: { color: '#9CA3AF', fontSize: 12 },
  bandSwatch: { width: 16, height: 9, borderRadius: 2, backgroundColor: 'rgba(52,208,88,0.32)' },
  tickSwatch: { width: 2, height: 13, backgroundColor: '#FFFFFF', marginLeft: 8 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 10 },
  controlSegment: { flex: 1 },
  dropBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 6, paddingVertical: 8 },
  dropText: { color: palette.accent, fontSize: 17, fontWeight: '600' },
  dropChev: { color: palette.accent, fontSize: 16, fontWeight: '700' },
  menu: { marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.07)' },
  menuLabel: { color: '#9CA3AF', fontSize: 11.5, fontWeight: '700', marginBottom: 6, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.08)' },
  chipActive: { backgroundColor: 'rgba(255,255,255,0.24)' },
  chipText: { color: '#9CA3AF', fontSize: 13, fontWeight: '700' },
  chipTextActive: { color: '#FFFFFF' },
  figures: { flexDirection: 'row', gap: 6, marginTop: 8, marginBottom: 6, paddingHorizontal: 4 },
  figure: { flex: 1, aspectRatio: 200 / 410 },
  detail: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  detailName: { color: '#FFFFFF', fontSize: 21, fontWeight: '800', width: 104 },
  detailValue: { minWidth: 88, textAlign: 'right' },
  exerciseRow: { alignItems: 'flex-end', marginTop: 4, marginBottom: 12 },
  pill: { paddingHorizontal: 18, paddingVertical: 11, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.08)' },
  pillText: { color: '#C3C7D1', fontSize: 15, fontWeight: '600' },
  rowSelected: { backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 10 },
  rangesWrap: { paddingVertical: 6, paddingHorizontal: 4 },
  exItem: { paddingVertical: 12, borderTopWidth: 1, borderTopColor: glass.edge },
  exName: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  exDetail: { color: '#9CA3AF', fontSize: 13, marginTop: 3 },
  rangesBtn: { color: palette.accent, fontSize: 13, fontWeight: '700' },
  note: { color: '#858B99', fontSize: 11.5, lineHeight: 17, marginTop: 12 },
  backdrop: { flex: 1, backgroundColor: 'rgba(5,7,10,0.85)', justifyContent: 'center', padding: 18 },
  sheet: { maxHeight: '86%', borderRadius: 24, padding: 18, backgroundColor: '#0E1118', borderWidth: 1, borderColor: glass.edge },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  sheetTitle: { color: '#FFFFFF', fontSize: 19, fontWeight: '900' },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  editInput: { width: 54, height: 40, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.09)', color: '#FFFFFF', textAlign: 'center', fontSize: 15 },
  reset: { alignSelf: 'center', paddingTop: 14 },
  resetText: { color: '#F87171', fontSize: 13, fontWeight: '700' },
}));
