import { useRouter } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { Pressable } from '../ui/Haptic';

import { palette, themedStyles } from '../../constants/themes';
import { Insight } from '../../lib/coach';
import { ROUTES } from '../../lib/nav';
import { GlassCard } from '../ui/Glass';
import { TONE } from '../ui/kit';

/** One insight row. Shared by the Home card and the Insights screen. */
export function InsightRow({ insight }: { insight: Insight }) {
  return (
    <View style={[styles.row, { borderLeftColor: TONE[insight.tone] }]}>
      <Text style={styles.emoji}>{insight.emoji}</Text>
      <View style={styles.rowText}>
        <Text style={styles.title}>{insight.title}</Text>
        <Text style={styles.body}>{insight.body}</Text>
      </View>
    </View>
  );
}

/** The top few coach insights, with a way into the full report. */
export function CoachCard({ insights, limit = 3 }: { insights: Insight[]; limit?: number }) {
  const router = useRouter();
  if (insights.length === 0) return null;

  return (
    <GlassCard style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.eyebrow}>FROM YOUR LOGS</Text>
        <Pressable
          onPress={() => router.navigate(ROUTES.insights)}
          accessibilityRole="button"
          accessibilityLabel="Open all insights"
        >
          <Text style={styles.link}>See report ›</Text>
        </Pressable>
      </View>

      <View style={styles.list}>
        {insights.slice(0, limit).map((insight) => (
          <InsightRow key={insight.id} insight={insight} />
        ))}
      </View>
    </GlassCard>
  );
}

const styles = themedStyles(() => ({
  card: { marginBottom: 18 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  eyebrow: {
    color: palette.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2,
  },
  link: { color: palette.accent, fontSize: 12, fontWeight: '800' },
  list: { gap: 10 },

  row: {
    flexDirection: 'row',
    gap: 11,
    paddingLeft: 12,
    paddingVertical: 4,
    borderLeftWidth: 3,
    borderLeftColor: TONE.tip,
  },
  emoji: { fontSize: 20, marginTop: 1 },
  rowText: { flex: 1 },
  title: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  body: { color: '#9CA3AF', fontSize: 12.5, lineHeight: 18, marginTop: 3 },
}));
