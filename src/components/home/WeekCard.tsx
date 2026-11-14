import { useRouter } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { Pressable } from '../ui/Haptic';

import { glass } from '../../constants/glassTheme';
import { palette, themedStyles } from '../../constants/themes';
import { describePR, formatVolume, titleCase } from '../../lib/fitness';
import { ROUTES } from '../../lib/nav';
import { Report } from '../../lib/report';
import { GlassCard } from '../ui/Glass';
import { TONE } from '../ui/kit';

/** This week at a glance: day-by-day dots, streak, volume and any fresh PR. */
export function WeekCard({ report }: { report: Report }) {
  const router = useRouter();
  const { thisWeek, plannedWeek, streak, volumeDeltaPct, weekDays, recentPRs } = report;
  const latestPR = recentPRs[0];

  return (
    <Pressable
      onPress={() => router.navigate(ROUTES.insights)}
      accessibilityRole="button"
      accessibilityLabel="Open weekly insights"
    >
      <GlassCard style={styles.card}>
        <View style={styles.headerRow}>
          <Text style={styles.eyebrow}>TAP FOR FULL REPORT</Text>
          {streak > 0 ? (
            <View style={styles.streak}>
              <Text style={styles.streakText}>
                🔥 {streak}-day streak
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.dayRow}>
          {weekDays.map((day, index) => (
            <View key={`${day.key}-${index}`} style={styles.dayCol}>
              <Text style={[styles.dayLabel, day.isToday && styles.dayLabelToday]}>
                {day.label}
              </Text>
              <View
                style={[
                  styles.dot,
                  day.status === 'done' && styles.dotDone,
                  day.status === 'today' && styles.dotToday,
                  day.status === 'upcoming' && styles.dotUpcoming,
                  day.status === 'rest' && styles.dotRest,
                  day.status === 'missed' && styles.dotMissed,
                ]}
              >
                <Text
                  style={[
                    styles.dotText,
                    day.status === 'done' && styles.dotTextDone,
                    day.status === 'missed' && styles.dotTextMissed,
                  ]}
                >
                  {day.status === 'done'
                    ? '✓'
                    : day.status === 'rest'
                      ? '–'
                      : day.status === 'missed'
                        ? '×'
                        : ''}
                </Text>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Text style={styles.statValue}>
              {thisWeek.sessions}
              <Text style={styles.statOf}> / {plannedWeek}</Text>
            </Text>
            <Text style={styles.statLabel}>sessions</Text>
          </View>

          <View style={styles.stat}>
            <Text style={styles.statValue}>{formatVolume(thisWeek.volume)}</Text>
            <Text style={styles.statLabel}>
              kg lifted
              {volumeDeltaPct !== null ? (
                <Text
                  style={{
                    color: volumeDeltaPct >= 0 ? TONE.good : TONE.warn,
                    fontWeight: '800',
                  }}
                >
                  {'  '}
                  {volumeDeltaPct >= 0 ? '▲' : '▼'} {Math.abs(volumeDeltaPct)}%
                </Text>
              ) : null}
            </Text>
          </View>

          <View style={styles.stat}>
            <Text style={styles.statValue}>{thisWeek.sets}</Text>
            <Text style={styles.statLabel}>sets</Text>
          </View>
        </View>

        {latestPR ? (
          <View style={styles.prBanner}>
            <Text style={styles.prEmoji}>🏆</Text>
            <Text style={styles.prText} numberOfLines={2}>
              New PR · {describePR({ ...latestPR, exercise: titleCase(latestPR.exercise) })}
            </Text>
          </View>
        ) : null}
      </GlassCard>
    </Pressable>
  );
}

const styles = themedStyles(() => ({
  card: { marginBottom: 18 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  eyebrow: {
    color: palette.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
  },
  streak: {
    backgroundColor: 'rgba(251,146,60,0.16)',
    borderColor: 'rgba(251,146,60,0.45)',
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 5,
    paddingHorizontal: 11,
  },
  streakText: { color: '#FDBA74', fontSize: 12, fontWeight: '800' },

  dayRow: { flexDirection: 'row', gap: 6, marginBottom: 16 },
  dayCol: { flex: 1, alignItems: 'center', gap: 7 },
  dayLabel: { color: '#858B99', fontSize: 11, fontWeight: '800' },
  dayLabelToday: { color: palette.accent },
  dot: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  dotDone: { backgroundColor: palette.accent, borderColor: palette.accent },
  dotToday: { borderColor: palette.accent, backgroundColor: glass.tint },
  dotUpcoming: { borderColor: 'rgba(255,255,255,0.18)' },
  dotRest: { backgroundColor: 'rgba(255,255,255,0.05)' },
  dotMissed: {
    backgroundColor: 'rgba(248,113,113,0.12)',
    borderColor: 'rgba(248,113,113,0.35)',
  },
  dotText: { color: '#858B99', fontSize: 14, fontWeight: '900' },
  dotTextDone: { color: '#10130B' },
  dotTextMissed: { color: '#FCA5A5' },

  statsRow: { flexDirection: 'row', gap: 10 },
  stat: {
    flex: 1,
    backgroundColor: glass.fillInset,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  statValue: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
  statOf: { color: '#858B99', fontSize: 14, fontWeight: '700' },
  statLabel: { color: '#858B99', fontSize: 11, marginTop: 3 },

  prBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    padding: 11,
    borderRadius: 14,
    backgroundColor: glass.tint,
    borderWidth: 1,
    borderColor: glass.tintEdge,
  },
  prEmoji: { fontSize: 20 },
  prText: { flex: 1, color: '#E5E7EB', fontSize: 12.5, fontWeight: '700', lineHeight: 18 },
}));
