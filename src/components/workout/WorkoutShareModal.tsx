import React, { useRef, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Share, Text, View } from 'react-native';
import * as Sharing from 'expo-sharing';
import ViewShot from 'react-native-view-shot';

import { palette, themedStyles } from '../../constants/themes';
import { formatDurationShort } from '../../lib/dates';

export type WorkoutShareData = {
  day: string;
  dateISO: string;
  exerciseCount: number;
  completedSets: number;
  totalSets: number;
  volumeKg: number;
  durationSec?: number;
  /** Best exercises, already formatted for display. */
  top: { name: string; detail: string }[];
  /** Personal records, already formatted. */
  prs: string[];
  /** Badges unlocked, already formatted. */
  badges: string[];
};

type Props = {
  data: WorkoutShareData | null;
  onClose: () => void;
};

/** Shown after finishing a workout: the same summary as before, as a card you can share. */
export function WorkoutShareModal({ data, onClose }: Props) {
  const shotRef = useRef<any>(null);
  const [busy, setBusy] = useState(false);
  if (!data) return null;

  const date = new Date(data.dateISO).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const textSummary =
    `${data.day} workout: ${data.exerciseCount} exercises, ${data.completedSets}/${data.totalSets} sets, ` +
    `${Math.round(data.volumeKg).toLocaleString()} kg` +
    (data.durationSec ? `, ${formatDurationShort(data.durationSec)}` : '') +
    ' — FitTrack AI';

  const share = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const uri = await shotRef.current?.capture?.();
      if (!uri) throw new Error('capture failed');
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share your FitTrack AI workout' });
      } else {
        await Share.share({ message: textSummary });
      }
    } catch {
      try {
        await Share.share({ message: textSummary });
      } catch {
        Alert.alert('Sharing unavailable', 'Could not create the share image on this device.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <Text style={styles.heading}>{data.day} workout completed!</Text>

          <ViewShot ref={shotRef} options={{ format: 'png', quality: 1 }} style={styles.shot}>
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.brand}>FITTRACK AI</Text>
                <Text style={styles.date}>{date}</Text>
              </View>
              <Text style={styles.title}>{data.day} workout</Text>

              <View style={styles.statsRow}>
                <Stat value={Math.round(data.volumeKg).toLocaleString()} label="KG LIFTED" />
                <Stat value={`${data.completedSets}/${data.totalSets}`} label="SETS" />
                <Stat
                  value={data.durationSec ? formatDurationShort(data.durationSec) : `${data.exerciseCount}`}
                  label={data.durationSec ? 'TIME' : 'EXERCISES'}
                />
              </View>

              {data.top.length > 0 ? (
                <View style={styles.list}>
                  {data.top.map((t, i) => (
                    <View key={`${t.name}-${i}`} style={styles.listRow}>
                      <Text style={styles.listName} numberOfLines={1}>{t.name}</Text>
                      <Text style={styles.listDetail}>{t.detail}</Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {data.prs.length > 0 ? (
                <View style={styles.prBox}>
                  <Text style={styles.prTitle}>🏆 {data.prs.length} new personal record{data.prs.length === 1 ? '' : 's'}</Text>
                  {data.prs.slice(0, 3).map((p, i) => (
                    <Text key={i} style={styles.prLine} numberOfLines={1}>• {p}</Text>
                  ))}
                </View>
              ) : null}

              {data.badges.length > 0 ? (
                <Text style={styles.badges}>🎖 {data.badges.join('  ')}</Text>
              ) : null}
            </View>
          </ViewShot>

          <Pressable onPress={share} disabled={busy} style={[styles.shareBtn, busy && { opacity: 0.6 }]} accessibilityRole="button">
            <Text style={styles.shareText}>{busy ? 'Preparing…' : 'Share workout'}</Text>
          </Pressable>
          <Pressable onPress={onClose} style={styles.doneBtn} accessibilityRole="button">
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
          <Text style={styles.saved}>Workout saved to your history on this device.</Text>
        </ScrollView>
      </View>
    </Modal>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = themedStyles(() => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(5,7,10,0.88)' },
  scroll: { alignItems: 'center', paddingVertical: 60, paddingHorizontal: 20, gap: 14 },
  heading: { color: '#FFFFFF', fontSize: 20, fontWeight: '800', marginBottom: 4 },
  shot: { backgroundColor: 'transparent' },
  card: {
    width: 320, padding: 22, borderRadius: 28, backgroundColor: '#0E1118',
    borderWidth: 1.5, borderColor: palette.accent, gap: 14,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { color: palette.accent, fontSize: 13, fontWeight: '900', letterSpacing: 3 },
  date: { color: '#9CA3AF', fontSize: 12, fontWeight: '600' },
  title: { color: '#FFFFFF', fontSize: 26, fontWeight: '900' },
  statsRow: { flexDirection: 'row', paddingVertical: 14, borderTopWidth: 1, borderBottomWidth: 1, borderColor: 'rgba(255,255,255,0.10)' },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  statLabel: { color: '#858B99', fontSize: 10.5, fontWeight: '800', letterSpacing: 1, marginTop: 3 },
  list: { gap: 8 },
  listRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  listName: { flex: 1, color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  listDetail: { color: palette.accent, fontSize: 13, fontWeight: '800' },
  prBox: { padding: 12, borderRadius: 16, backgroundColor: 'rgba(251,191,36,0.12)', gap: 4 },
  prTitle: { color: '#FBBF24', fontSize: 13.5, fontWeight: '900' },
  prLine: { color: '#E5E7EB', fontSize: 12.5 },
  badges: { color: '#E5E7EB', fontSize: 13, fontWeight: '700' },
  shareBtn: {
    width: 320, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center',
    backgroundColor: palette.accent, marginTop: 6,
  },
  shareText: { color: '#0B0D12', fontSize: 16, fontWeight: '900' },
  doneBtn: {
    width: 320, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  doneText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  saved: { color: '#858B99', fontSize: 12 },
}));
