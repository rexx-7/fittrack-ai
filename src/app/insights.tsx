import { useRouter } from 'expo-router';
import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Pressable } from '../components/ui/Haptic';

import { InsightRow } from '../components/home/CoachCard';
import { FocusGate } from '../components/ui/FocusGate';
import { BarChart, Heatmap } from '../components/ui/charts';
import {
  EmptyNote,
  Panel,
  ProgressBar,
  Screen,
  SectionTitle,
  TONE,
  Tile,
  Tone,
} from '../components/ui/kit';
import { glass } from '../constants/glassTheme';
import { palette, themedStyles } from '../constants/themes';
import { parseDateKey, shortDate } from '../lib/dates';
import {
  BalanceStatus,
  MUSCLE_GROUPS,
  balanceStatus,
  formatKg,
  formatVolume,
  titleCase,
} from '../lib/fitness';
import { ROUTES } from '../lib/nav';
import { useFitnessData } from '../hooks/use-fitness-data';

const DAY_NAMES = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const dayLabel = (key: string) => DAY_NAMES[parseDateKey(key).getDay()] ?? '';

const signed = (value: number, decimals = 1) =>
  `${value >= 0 ? '+' : '-'}${Math.abs(value).toFixed(decimals)}`;

const BALANCE_TEXT: Record<BalanceStatus, { label: string; tone: Tone }> = {
  none: { label: 'None', tone: 'muted' },
  low: { label: 'Low', tone: 'warn' },
  ontrack: { label: 'On track', tone: 'good' },
  high: { label: 'High', tone: 'tip' },
};

function InsightsScreen() {
  const router = useRouter();
  const { data, report, loading } = useFitnessData();

  if (loading || !data || !report) {
    return (
      <Screen title="Insights">
        <ActivityIndicator color={palette.accent} style={styles.loader} />
      </Screen>
    );
  }

  const { profile } = data;
  const weekStartKey = report.weekDays[0]?.key ?? '';
  const prsThisWeek = report.prs.filter((p) => p.dateKey >= weekStartKey).length;
  const { thisWeek, volumeDeltaPct, nutrition7, water7, weight } = report;

  const waterGoal =
    [...water7.days].reverse().find((d) => d.goal > 0)?.goal ?? 3000;

  const earned = report.badges.filter((b) => b.earned);
  const locked = report.badges
    .filter((b) => !b.earned)
    .sort((a, b) => b.progress - a.progress);

  return (
    <Screen
      title="Insights"
      subtitle="Your week, your trends and your wins, worked out from what you've logged. Everything stays on your device."
    >
      {/* ------------------------------------------------------------ Week */}
      <SectionTitle title="This week" />
      <Panel>
        <View style={styles.tileRow}>
          <Tile
            value={`${thisWeek.sessions}/${report.plannedWeek}`}
            label="Sessions"
            sub={report.streak > 0 ? `🔥 ${report.streak}-day streak` : undefined}
            subTone="warn"
          />
          <Tile
            value={formatVolume(thisWeek.volume)}
            label="Volume (kg)"
            sub={
              volumeDeltaPct !== null
                ? `${volumeDeltaPct >= 0 ? '▲' : '▼'} ${Math.abs(volumeDeltaPct)}% vs last week`
                : undefined
            }
            subTone={volumeDeltaPct !== null && volumeDeltaPct < 0 ? 'warn' : 'good'}
          />
        </View>
        <View style={[styles.tileRow, styles.tileRowGap]}>
          <Tile value={String(thisWeek.sets)} label="Sets" />
          <Tile
            value={thisWeek.avgMinutes > 0 ? `${Math.round(thisWeek.avgMinutes)} min` : '–'}
            label="Avg session"
          />
          <Tile value={String(prsThisWeek)} label="New PRs" />
        </View>
        {report.cardioWeek.sessions > 0 ? (
          <Text style={styles.footnote}>
            Cardio: {report.cardioWeek.sessions} session
            {report.cardioWeek.sessions === 1 ? '' : 's'} · {report.cardioWeek.minutes} min
            {report.cardioWeek.km > 0 ? ` · ${report.cardioWeek.km} km` : ''}
          </Text>
        ) : null}
      </Panel>

      {/* ----------------------------------------------------------- Coach */}
      <SectionTitle title="Coach" />
      <Panel>
        {report.insights.length === 0 ? (
          <EmptyNote>
            Nothing to flag right now. Keep logging and tips will show up here.
          </EmptyNote>
        ) : (
          <View style={styles.insightList}>
            {report.insights.map((insight) => (
              <InsightRow key={insight.id} insight={insight} />
            ))}
          </View>
        )}
      </Panel>

      {/* ----------------------------------------------------- Consistency */}
      <SectionTitle title="Consistency" />
      <Panel>
        <View style={styles.heatWrap}>
          <Heatmap grid={report.heat} cell={19} gap={4} />
        </View>
        <View style={styles.heatFooter}>
          <Text style={styles.footnote}>Last 12 weeks · Monday at the top</Text>
          <Text style={styles.footnote}>
            Best streak: <Text style={styles.strong}>{report.longest}</Text> days
          </Text>
        </View>
      </Panel>

      {/* ----------------------------------------------------- Muscle balance */}
      <SectionTitle title="Muscle balance" />
      <Panel>
        <Text style={styles.hint}>
          Hard sets in the last 7 days. Roughly 6 to 20 per muscle each week is a good range for growth.
        </Text>
        <View style={styles.balanceList}>
          {MUSCLE_GROUPS.map((group) => {
            const sets = report.muscleSets7[group] ?? 0;
            const status = balanceStatus(sets);
            const meta = BALANCE_TEXT[status];

            return (
              <View key={group} style={styles.balanceRow}>
                <Text style={styles.balanceName}>{group}</Text>
                <View style={styles.balanceBar}>
                  <ProgressBar value={sets} max={20} color={TONE[meta.tone]} />
                </View>
                <Text style={styles.balanceSets}>{sets}</Text>
                <Text style={[styles.balanceStatus, { color: TONE[meta.tone] }]}>
                  {meta.label}
                </Text>
              </View>
            );
          })}
        </View>
      </Panel>

      {/* ------------------------------------------------------- Nutrition */}
      <SectionTitle title="Nutrition" />
      <Panel>
        {nutrition7.loggedDays === 0 ? (
          <EmptyNote>
            No meals logged in the last 7 days. Log food on the Nutrition tab to see your calorie trend here.
          </EmptyNote>
        ) : (
          <>
            <BarChart
              height={130}
              target={profile.calories}
              data={nutrition7.days.map((d, i) => ({
                label: dayLabel(d.key),
                value: d.calories,
                empty: !d.logged,
                highlight: i === nutrition7.days.length - 1,
              }))}
            />
            <View style={[styles.tileRow, styles.tileRowGap]}>
              <Tile
                value={nutrition7.avgCalories.toLocaleString('en-IN')}
                label="Avg kcal"
                sub={`target ${Math.round(profile.calories).toLocaleString('en-IN')}`}
              />
              <Tile
                value={`${nutrition7.avgProtein} g`}
                label="Avg protein"
                sub={`target ${Math.round(profile.protein)} g`}
                subTone={nutrition7.avgProtein >= profile.protein * 0.9 ? 'good' : 'warn'}
              />
              <Tile value={`${nutrition7.loggedDays}/7`} label="Days logged" />
            </View>
          </>
        )}
      </Panel>

      {/* ------------------------------------------------------- Hydration */}
      <SectionTitle title="Hydration" />
      <Panel>
        {water7.loggedDays === 0 ? (
          <EmptyNote>
            Water you log on Home is remembered day by day from now on, so your weekly view will fill in.
          </EmptyNote>
        ) : (
          <>
            <BarChart
              height={110}
              target={waterGoal}
              format={(v) => `${(v / 1000).toFixed(1)}L`}
              data={water7.days.map((d) => ({
                label: dayLabel(d.key),
                value: d.amount,
                empty: !d.logged,
                highlight: d.met,
              }))}
            />
            <Text style={[styles.footnote, styles.footnoteGap]}>
              Goal met on <Text style={styles.strong}>{water7.metDays}</Text> of the last 7 days
            </Text>
          </>
        )}
      </Panel>

      {/* ------------------------------------------------------------ Body */}
      <SectionTitle
        title="Body"
        right={
          <Pressable onPress={() => router.navigate(ROUTES.progress)} accessibilityRole="button">
            <Text style={styles.link}>Open Progress ›</Text>
          </Pressable>
        }
      />
      <Panel>
        {weight.current === null ? (
          <EmptyNote>
            Log a few weigh-ins on the Progress tab to see your trend and goal date.
          </EmptyNote>
        ) : (
          <>
            <View style={styles.tileRow}>
              <Tile
                value={`${weight.current.toFixed(1)} kg`}
                label="Latest weight"
                sub={`goal ${profile.targetWeight} kg`}
              />
              <Tile
                value={weight.change !== null ? `${signed(weight.change)} kg` : '–'}
                label="Since your first"
              />
            </View>
            <View style={[styles.tileRow, styles.tileRowGap]}>
              <Tile
                value={weight.ratePerWeek !== null ? `${signed(weight.ratePerWeek, 2)}` : '–'}
                label="kg per week"
                sub={weight.ratePerWeek === null ? 'needs 3+ weigh-ins over a week' : undefined}
              />
              <Tile
                value={
                  weight.eta
                    ? weight.eta.reached
                      ? 'Reached 🎉'
                      : weight.eta.date.toLocaleDateString(undefined, {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })
                    : '–'
                }
                label="Goal date at this pace"
              />
            </View>
            <View style={styles.goalBar}>
              <ProgressBar value={weight.progressPct} max={100} />
              <Text style={styles.footnote}>{Math.round(weight.progressPct)}% of the way to your goal</Text>
            </View>
          </>
        )}
      </Panel>

      {/* --------------------------------------------------------- Records */}
      <SectionTitle
        title="Personal records"
        right={
          <Pressable onPress={() => router.navigate(ROUTES.exerciseProgress)} accessibilityRole="button">
            <Text style={styles.link}>Exercise progress ›</Text>
          </Pressable>
        }
      />
      <Panel>
        {report.records.length === 0 ? (
          <EmptyNote>Finish a workout and your best lifts will be listed here.</EmptyNote>
        ) : (
          report.records.slice(0, 8).map((record, index) => (
            <View
              key={record.key}
              style={[styles.recordRow, index > 0 && styles.recordDivider]}
            >
              <View style={styles.recordMain}>
                <Text style={styles.recordName} numberOfLines={1}>
                  {titleCase(record.exercise)}
                </Text>
                <Text style={styles.recordMeta}>
                  {record.sessions} session{record.sessions === 1 ? '' : 's'} · {shortDate(record.dateKey)}
                </Text>
              </View>
              <View style={styles.recordRight}>
                <Text style={styles.recordBest}>
                  {record.bestWeight > 0
                    ? `${formatKg(record.bestWeight)} kg × ${record.bestWeightReps}`
                    : `${record.bestWeightReps} reps`}
                </Text>
                {record.best1RM > 0 ? (
                  <Text style={styles.recordMeta}>est. 1RM {Math.round(record.best1RM)} kg</Text>
                ) : null}
              </View>
            </View>
          ))
        )}
      </Panel>

      {/* ---------------------------------------------------- Achievements */}
      <SectionTitle
        title="Achievements"
        right={
          <Text style={styles.footnote}>
            {report.earnedCount} of {report.badges.length}
          </Text>
        }
      />
      <View style={styles.badgeProgress}>
        <ProgressBar value={report.earnedCount} max={report.badges.length} />
      </View>
      <View style={styles.badgeGrid}>
        {[...earned, ...locked].map((badge) => (
          <View
            key={badge.id}
            style={[styles.badge, !badge.earned && styles.badgeLocked]}
            accessibilityLabel={`${badge.title}: ${badge.description}${badge.earned ? ', unlocked' : ''}`}
          >
            <Text style={[styles.badgeEmoji, !badge.earned && styles.badgeEmojiLocked]}>
              {badge.emoji}
            </Text>
            <Text style={styles.badgeTitle} numberOfLines={1}>
              {badge.title}
            </Text>
            <Text style={styles.badgeDesc} numberOfLines={2}>
              {badge.description}
            </Text>
            {badge.earned ? (
              <Text style={styles.badgeEarned}>Unlocked</Text>
            ) : (
              <View style={styles.badgeBar}>
                <ProgressBar value={badge.progress} max={1} />
                <Text style={styles.badgeCount}>
                  {badge.target >= 1000
                    ? `${formatVolume(badge.value)} / ${formatVolume(badge.target)}`
                    : `${Math.floor(badge.value)} / ${badge.target}`}
                </Text>
              </View>
            )}
          </View>
        ))}
      </View>
    </Screen>
  );
}

export default function InsightsScreenGated() {
  return (
    <FocusGate>
      <InsightsScreen />
    </FocusGate>
  );
}

const styles = themedStyles(() => ({
  loader: { marginTop: 40 },
  tileRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tileRowGap: { marginTop: 10 },
  footnote: { color: '#858B99', fontSize: 12 },
  footnoteGap: { marginTop: 10 },
  strong: { color: '#FFFFFF', fontWeight: '800' },
  hint: { color: '#858B99', fontSize: 12.5, lineHeight: 18, marginBottom: 14 },
  link: { color: palette.accent, fontSize: 12, fontWeight: '800' },

  insightList: { gap: 12 },

  heatWrap: { alignItems: 'center' },
  heatFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    flexWrap: 'wrap',
    gap: 6,
  },

  balanceList: { gap: 11 },
  balanceRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  balanceName: { color: '#E5E7EB', fontSize: 13, fontWeight: '700', width: 78 },
  balanceBar: { flex: 1 },
  balanceSets: { color: '#FFFFFF', fontSize: 13, fontWeight: '800', width: 24, textAlign: 'right' },
  balanceStatus: { fontSize: 11, fontWeight: '800', width: 58 },

  goalBar: { marginTop: 14, gap: 8 },

  recordRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  recordDivider: { borderTopWidth: 1, borderTopColor: glass.edge },
  recordMain: { flex: 1 },
  recordRight: { alignItems: 'flex-end' },
  recordName: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  recordMeta: { color: '#858B99', fontSize: 11, marginTop: 3 },
  recordBest: { color: palette.accent, fontSize: 14, fontWeight: '800' },

  badgeProgress: { marginBottom: 14 },
  badgeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  badge: {
    flexBasis: '47%',
    flexGrow: 1,
    maxWidth: '48.5%',
    backgroundColor: glass.tint,
    borderColor: glass.tintEdge,
    borderWidth: 1,
    borderRadius: 16,
    padding: 13,
  },
  badgeLocked: {
    backgroundColor: glass.fill,
    borderColor: glass.edge,
  },
  badgeEmoji: { fontSize: 26 },
  badgeEmojiLocked: { opacity: 0.35 },
  badgeTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', marginTop: 8 },
  badgeDesc: { color: '#858B99', fontSize: 11.5, lineHeight: 16, marginTop: 3, minHeight: 32 },
  badgeEarned: { color: palette.accent, fontSize: 11, fontWeight: '800', marginTop: 8 },
  badgeBar: { marginTop: 8, gap: 5 },
  badgeCount: { color: '#858B99', fontSize: 10.5, fontWeight: '700' },
}));
