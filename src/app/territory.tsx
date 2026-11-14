import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { Pressable } from '../components/ui/Haptic';

import { FocusGate } from '../components/ui/FocusGate';
import { TerritoryMap } from '../components/ui/TerritoryMap';
import {
  ActionButton,
  Panel,
  Screen,
  SectionTitle,
  Tile,
} from '../components/ui/kit';
import { glass } from '../constants/glassTheme';
import { palette, themedStyles } from '../constants/themes';
import { KEYS } from '../lib/keys';
import { ROUTES } from '../lib/nav';
import { readJSON } from '../lib/storage';
import {
  Bounds,
  RouteInput,
  RunResult,
  View as MapView,
  buildTerritory,
  normalizeRoutes,
} from '../lib/territory';

// Optional street map under your territory. Set these in .env (see CHANGES.md).
const TILE_URL = process.env.EXPO_PUBLIC_MAP_TILE_URL || undefined;
const TILE_ATTRIBUTION = process.env.EXPO_PUBLIC_MAP_ATTRIBUTION || '© OpenStreetMap contributors';

const formatArea = (km2: number) =>
  km2 >= 0.1 ? `${km2.toFixed(2)} km²` : `${Math.round(km2 * 100)} ha`;

const typeEmoji = (type: string) => {
  const t = type.toLowerCase();
  if (t.includes('walk')) return '🚶';
  if (t.includes('cycl') || t.includes('ride') || t.includes('bike')) return '🚴';
  if (t.includes('hik')) return '🥾';
  return '🏃';
};

function TerritoryScreen() {
  const router = useRouter();
  const [routes, setRoutes] = useState<RouteInput[] | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [view, setView] = useState<MapView | null>(null);
  const [focus, setFocus] = useState<{ key: number; bounds: Bounds } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [touching, setTouching] = useState(false);
  const [showHow, setShowHow] = useState(false);

  const load = useCallback(async () => {
    const raw = await readJSON<unknown>(KEYS.cardio, []);
    setRoutes(normalizeRoutes(raw));
    setNow(Date.now());
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const territory = useMemo(() => buildTerritory(routes ?? [], now), [routes, now]);
  const { stats } = territory;

  // Re-fit the map only when the territory actually changed (a new run), so
  // coming back to the tab doesn't undo where you had panned to.
  const signature = `${stats.runs}:${stats.cells}`;
  useEffect(() => {
    setSelected(null);
    if (territory.bounds) {
      const bounds = territory.bounds;
      setFocus((current) => ({ key: (current ? current.key : 0) + 1, bounds }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const selectRun = (run: RunResult) => {
    if (selected === run.id) {
      setSelected(null);
      if (territory.bounds) {
        const bounds = territory.bounds;
        setFocus((current) => ({ key: (current ? current.key : 0) + 1, bounds }));
      }
      return;
    }

    setSelected(run.id);
    if (run.bounds) {
      const bounds = run.bounds;
      setFocus((current) => ({ key: (current ? current.key : 0) + 1, bounds }));
    }
  };

  const recent = [...territory.runs].reverse().slice(0, 12);
  const loading = routes === null;

  return (
    <Screen
      title="Territory"
      subtitle="Every hexagon you run through is yours. Close a loop and the whole inside is yours too."
      scrollEnabled={!touching}
    >
      {loading ? (
        <Text style={styles.muted}>Loading your runs…</Text>
      ) : stats.runs === 0 ? (
        <Panel>
          <Text style={styles.emptyTitle}>No GPS runs yet</Text>
          <Text style={styles.emptyText}>
            Record a walk, run or ride on the Cardio tab with GPS on, and your first territory
            appears here. Indoor sessions (treadmill, indoor bike) have no route, so they don't count.
          </Text>
          <ActionButton title="Record a run" onPress={() => router.navigate(ROUTES.cardio)} />
        </Panel>
      ) : (
        <>
          <View style={styles.tileRow}>
            <Tile compact value={formatArea(stats.areaKm2)} label="Territory" />
            <Tile compact value={String(stats.cells)} label="Hexagons" />
            <Tile compact value={String(stats.loops)} label="Loops closed" />
          </View>

          <SectionTitle title="Your map" />
          <TerritoryMap
            territory={territory}
            view={view}
            onViewChange={setView}
            now={now}
            selectedRunId={selected}
            focusRequest={focus}
            tileTemplate={TILE_URL}
            attribution={TILE_ATTRIBUTION}
            onTouching={setTouching}
          />

          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: palette.accent, opacity: 0.85 }]} />
              <Text style={styles.legendText}>Fresh {stats.fresh}</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: palette.accent, opacity: 0.35 }]} />
              <Text style={styles.legendText}>Fading {stats.fading}</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: '#94A3B8', opacity: 0.5 }]} />
              <Text style={styles.legendText}>Stale {stats.stale}</Text>
            </View>
            <Text style={styles.legendNew}>+{stats.newThisWeek} this week</Text>
          </View>

          <SectionTitle title="Your runs" />
          <Panel>
            {recent.map((run, index) => {
              const active = selected === run.id;

              return (
                <Pressable
                  key={run.id}
                  onPress={() => selectRun(run)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Show run from ${new Date(run.startedAt).toDateString()} on the map`}
                  style={[styles.runRow, index > 0 && styles.divider, active && styles.runActive]}
                >
                  <Text style={styles.runEmoji}>{typeEmoji(run.type)}</Text>
                  <View style={styles.runMain}>
                    <Text style={styles.runDate}>
                      {new Date(run.startedAt).toLocaleDateString(undefined, {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </Text>
                    <Text style={styles.runMeta}>
                      {run.type}
                      {run.distanceM > 0 ? ` · ${(run.distanceM / 1000).toFixed(1)} km` : ''}
                      {run.loops > 0
                        ? ` · 🔁 ${run.loops} loop${run.loops === 1 ? '' : 's'}`
                        : ''}
                    </Text>
                  </View>
                  <View style={styles.runRight}>
                    <Text style={[styles.runNew, run.newCells === 0 && styles.runNewZero]}>
                      {run.newCells > 0 ? `+${run.newCells}` : '0 new'}
                    </Text>
                    <Text style={styles.runMeta}>hexagons</Text>
                  </View>
                </Pressable>
              );
            })}
          </Panel>
        </>
      )}

      <SectionTitle
        title="How it works"
        right={
          <Pressable onPress={() => setShowHow((v) => !v)} accessibilityRole="button">
            <Text style={styles.link}>{showHow ? 'Hide' : 'Show'}</Text>
          </Pressable>
        }
      />
      {showHow ? (
        <Panel>
          <Text style={styles.rule}>
            <Text style={styles.ruleStrong}>Run through it.</Text> Every hexagon your GPS route
            passes through becomes yours.
          </Text>
          <Text style={styles.rule}>
            <Text style={styles.ruleStrong}>Close a loop.</Text> Come back to within about 50 m of
            a point you already passed, around an area at least a small block wide, and every
            hexagon inside the loop is yours too.
          </Text>
          <Text style={styles.rule}>
            <Text style={styles.ruleStrong}>Keep it fresh.</Text> Hexagons stay bright for 7 days,
            dim for 21, then turn grey until you run through them again.
          </Text>
          <Text style={styles.rule}>
            <Text style={styles.ruleStrong}>Fair play.</Text> Poor GPS fixes and car-speed jumps are
            ignored, and a lost signal never claims the ground in between.
          </Text>
          <Text style={[styles.rule, styles.ruleLast]}>
            This is the solo version: it shows only your own ground, built from the runs saved on
            this phone. Taking territory from other players needs an online version.
          </Text>
        </Panel>
      ) : null}
    </Screen>
  );
}

export default function TerritoryScreenGated() {
  return (
    <FocusGate>
      <TerritoryScreen />
    </FocusGate>
  );
}

const styles = themedStyles(() => ({
  muted: { color: '#858B99', fontSize: 14, marginTop: 8 },
  tileRow: { flexDirection: 'row', gap: 10 },
  link: { color: palette.accent, fontSize: 12, fontWeight: '800' },

  emptyTitle: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  emptyText: { color: '#9CA3AF', fontSize: 13.5, lineHeight: 20, marginTop: 8, marginBottom: 16 },

  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 14,
    marginTop: 12,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
  legendText: { color: '#C3C7D1', fontSize: 12, fontWeight: '700' },
  legendNew: { color: palette.accent, fontSize: 12, fontWeight: '800', marginLeft: 'auto' },

  divider: { borderTopWidth: 1, borderTopColor: glass.edge },
  runRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 12,
  },
  runActive: { backgroundColor: glass.tint },
  runEmoji: { fontSize: 22 },
  runMain: { flex: 1 },
  runDate: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  runMeta: { color: '#858B99', fontSize: 11.5, marginTop: 3 },
  runRight: { alignItems: 'flex-end' },
  runNew: { color: palette.accent, fontSize: 16, fontWeight: '800' },
  runNewZero: { color: '#858B99' },

  rule: { color: '#C3C7D1', fontSize: 13, lineHeight: 20, marginBottom: 12 },
  ruleStrong: { color: '#FFFFFF', fontWeight: '800' },
  ruleLast: { color: '#858B99', marginBottom: 0 },
}));
