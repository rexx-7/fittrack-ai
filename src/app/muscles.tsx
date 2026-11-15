import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Ellipse, G, Path, Rect } from 'react-native-svg';

import { FocusGate } from '../components/ui/FocusGate';
import { Chip, EmptyNote, Panel, ProgressBar, Screen, SectionTitle, TONE } from '../components/ui/kit';
import { glass } from '../constants/glassTheme';
import { themedStyles } from '../constants/themes';
import { Workout, normalizeHistory } from '../lib/fitness';
import { KEYS } from '../lib/keys';
import {
  MuscleInfo,
  STATUS_COLOR,
  STATUS_LABEL,
  WEEKLY_SET_GUIDE,
  describeSince,
  muscleReport,
  volumeColor,
} from '../lib/muscles';

type Mode = 'recovery' | 'volume' | 'untrained';

/** Colour for one muscle in the chosen view. */
function colorFor(info: MuscleInfo, mode: Mode): string {
  if (mode === 'volume') return volumeColor(info.setsLast7);
  if (mode === 'untrained') {
    if (info.daysSince === null) return '#F87171';
    if (info.daysSince >= 7) return '#FBBF24';
    if (info.daysSince >= 4) return '#38BDF8';
    return '#334155';
  }
  return STATUS_COLOR[info.status];
}

/**
 * A simple front and back body, drawn from basic shapes. Each of the seven
 * muscle groups the app tracks is one coloured region (the legs are one group).
 */
function BodyMap({ color }: { color: (muscle: string) => string }) {
  const base = '#1F2937';
  const outline = 'rgba(255,255,255,0.14)';
  return (
    <Svg width="100%" height={300} viewBox="0 0 320 300">
      {/* FRONT */}
      <G>
        <Ellipse cx={80} cy={22} rx={16} ry={19} fill={base} stroke={outline} />
        <Rect x={72} y={38} width={16} height={10} fill={base} />
        {/* shoulders */}
        <Ellipse cx={50} cy={58} rx={15} ry={13} fill={color('Shoulders')} />
        <Ellipse cx={110} cy={58} rx={15} ry={13} fill={color('Shoulders')} />
        {/* chest */}
        <Path d="M58 52 Q80 46 102 52 L100 82 Q80 92 60 82 Z" fill={color('Chest')} />
        {/* abs */}
        <Rect x={64} y={86} width={32} height={50} rx={8} fill={color('Abs')} />
        {/* arms: biceps */}
        <Rect x={26} y={68} width={16} height={46} rx={8} fill={color('Biceps')} />
        <Rect x={118} y={68} width={16} height={46} rx={8} fill={color('Biceps')} />
        <Rect x={24} y={116} width={14} height={44} rx={7} fill={base} stroke={outline} />
        <Rect x={122} y={116} width={14} height={44} rx={7} fill={base} stroke={outline} />
        {/* hips + legs */}
        <Rect x={62} y={138} width={36} height={18} rx={6} fill={base} stroke={outline} />
        <Rect x={60} y={158} width={18} height={100} rx={9} fill={color('Legs')} />
        <Rect x={82} y={158} width={18} height={100} rx={9} fill={color('Legs')} />
        <Rect x={61} y={262} width={16} height={30} rx={7} fill={color('Legs')} opacity={0.7} />
        <Rect x={83} y={262} width={16} height={30} rx={7} fill={color('Legs')} opacity={0.7} />
      </G>

      {/* BACK */}
      <G transform="translate(160 0)">
        <Ellipse cx={80} cy={22} rx={16} ry={19} fill={base} stroke={outline} />
        <Rect x={72} y={38} width={16} height={10} fill={base} />
        {/* rear shoulders */}
        <Ellipse cx={50} cy={58} rx={15} ry={13} fill={color('Shoulders')} />
        <Ellipse cx={110} cy={58} rx={15} ry={13} fill={color('Shoulders')} />
        {/* back */}
        <Path d="M58 50 Q80 44 102 50 L98 112 Q80 122 62 112 Z" fill={color('Back')} />
        {/* triceps */}
        <Rect x={26} y={68} width={16} height={46} rx={8} fill={color('Triceps')} />
        <Rect x={118} y={68} width={16} height={46} rx={8} fill={color('Triceps')} />
        <Rect x={24} y={116} width={14} height={44} rx={7} fill={base} stroke={outline} />
        <Rect x={122} y={116} width={14} height={44} rx={7} fill={base} stroke={outline} />
        {/* lower back / glutes / legs */}
        <Rect x={64} y={114} width={32} height={20} rx={8} fill={color('Back')} opacity={0.75} />
        <Rect x={62} y={136} width={36} height={22} rx={9} fill={color('Legs')} />
        <Rect x={60} y={160} width={18} height={98} rx={9} fill={color('Legs')} />
        <Rect x={82} y={160} width={18} height={98} rx={9} fill={color('Legs')} />
        <Rect x={61} y={262} width={16} height={30} rx={7} fill={color('Legs')} opacity={0.7} />
        <Rect x={83} y={262} width={16} height={30} rx={7} fill={color('Legs')} opacity={0.7} />
      </G>
    </Svg>
  );
}

function MusclesScreen() {
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [mode, setMode] = useState<Mode>('recovery');
  const [loaded, setLoaded] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      AsyncStorage.getItem(KEYS.history)
        .then((raw) => {
          if (alive) setWorkouts(normalizeHistory(raw ? JSON.parse(raw) : []));
        })
        .catch(() => undefined)
        .finally(() => alive && setLoaded(true));
      return () => {
        alive = false;
      };
    }, []),
  );

  const report = useMemo(() => muscleReport(workouts), [workouts]);
  const byName = useMemo(() => new Map(report.map((r) => [r.muscle as string, r])), [report]);
  const colorOf = (muscle: string) => {
    const info = byName.get(muscle);
    return info ? colorFor(info, mode) : '#334155';
  };

  const legend: [string, string][] =
    mode === 'recovery'
      ? [
          [STATUS_COLOR.fresh, 'Just trained'],
          [STATUS_COLOR.recovering, 'Recovering'],
          [STATUS_COLOR.ready, 'Ready'],
          [STATUS_COLOR.untrained, 'Not lately'],
        ]
      : mode === 'volume'
        ? [
            ['#334155', 'None'],
            ['#38BDF8', `Under ${WEEKLY_SET_GUIDE.low} sets`],
            ['#34D399', `${WEEKLY_SET_GUIDE.low}-${WEEKLY_SET_GUIDE.high} sets`],
            ['#FBBF24', `Over ${WEEKLY_SET_GUIDE.high}`],
          ]
        : [
            ['#334155', 'This week'],
            ['#38BDF8', '4-6 days'],
            ['#FBBF24', '7+ days'],
            ['#F87171', 'Never'],
          ];

  const sorted = [...report].sort((a, b) => b.setsLast7 - a.setsLast7);
  const maxSets = Math.max(WEEKLY_SET_GUIDE.high, ...report.map((r) => r.setsLast7));

  return (
    <Screen
      title="Muscle recovery"
      subtitle="See which muscles are rested, which are still recovering, and where your weekly sets went."
    >
      <View style={styles.row}>
        <Chip label="Recovery" active={mode === 'recovery'} onPress={() => setMode('recovery')} />
        <Chip label="Weekly volume" active={mode === 'volume'} onPress={() => setMode('volume')} />
        <Chip label="Untrained" active={mode === 'untrained'} onPress={() => setMode('untrained')} />
      </View>

      <Panel>
        <BodyMap color={colorOf} />
        <View style={styles.bodyLabels}>
          <Text style={styles.bodyLabel}>FRONT</Text>
          <Text style={styles.bodyLabel}>BACK</Text>
        </View>
        <View style={styles.legend}>
          {legend.map(([c, label]) => (
            <View key={label} style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: c }]} />
              <Text style={styles.legendText}>{label}</Text>
            </View>
          ))}
        </View>
      </Panel>

      {loaded && workouts.length === 0 ? (
        <EmptyNote>Log a workout and your muscles will light up here.</EmptyNote>
      ) : null}

      <SectionTitle title="Muscle by muscle" />
      <Panel>
        {sorted.map((info, i) => (
          <View key={info.muscle} style={[styles.item, i > 0 && styles.divider]}>
            <View style={styles.itemTop}>
              <View style={styles.itemName}>
                <View style={[styles.swatch, { backgroundColor: colorFor(info, mode) }]} />
                <Text style={styles.muscle}>{info.muscle}</Text>
              </View>
              <Text style={[styles.status, { color: info.status === 'untrained' ? TONE.muted : STATUS_COLOR[info.status] }]}>
                {STATUS_LABEL[info.status]}
              </Text>
            </View>
            <Text style={styles.sub}>
              Last trained: {describeSince(info)} · {info.setsLast7} set{info.setsLast7 === 1 ? '' : 's'} in 7 days
              {info.setsThisWeek !== info.setsLast7 ? ` · ${info.setsThisWeek} this week` : ''}
            </Text>
            <ProgressBar value={info.setsLast7} max={maxSets} color={volumeColor(info.setsLast7)} />
          </View>
        ))}
      </Panel>

      <Text style={styles.footnote}>
        Recovery times are common rules of thumb (about 2 to 3 days for most muscles), not a measurement of your body. The{' '}
        {WEEKLY_SET_GUIDE.low}-{WEEKLY_SET_GUIDE.high} working sets a week guide is a general starting point. Warm-up sets are not counted.
      </Text>
    </Screen>
  );
}

export default function MusclesScreenGated() {
  return (
    <FocusGate>
      <MusclesScreen />
    </FocusGate>
  );
}

const styles = themedStyles(() => ({
  row: { flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' },
  bodyLabels: { flexDirection: 'row', justifyContent: 'space-around', marginTop: 2 },
  bodyLabel: { color: '#858B99', fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 14, justifyContent: 'center' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendText: { color: '#C3C7D1', fontSize: 12 },
  swatch: { width: 12, height: 12, borderRadius: 6 },
  item: { paddingVertical: 12, gap: 6 },
  divider: { borderTopWidth: 1, borderTopColor: glass.edge },
  itemTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  itemName: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  muscle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  status: { fontSize: 12, fontWeight: '800' },
  sub: { color: '#858B99', fontSize: 12 },
  footnote: { color: '#858B99', fontSize: 11.5, lineHeight: 17, marginTop: 14 },
}));
