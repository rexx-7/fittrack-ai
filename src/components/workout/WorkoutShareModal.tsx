import React, { useRef, useState } from 'react';
import { Alert, Modal, ScrollView, Share, Text, View } from 'react-native';
import { Pressable } from '../ui/Haptic';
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

          <View style={styles.preview}>
            <ViewShot ref={shotRef} options={{ format: 'png', quality: 1 }} style={styles.shot}>
              <View style={styles.card}>
                <Text style={styles.label}>{data.day} workout</Text>
                <Text style={styles.date}>{date}</Text>

                <Text style={[styles.label, styles.gap]}>Volume</Text>
                <Text style={styles.value}>{Math.round(data.volumeKg).toLocaleString()} kg</Text>
                <Text style={[styles.label, styles.gap]}>Sets</Text>
                <Text style={styles.value}>{data.completedSets}/{data.totalSets}</Text>
                <Text style={[styles.label, styles.gap]}>{data.durationSec ? 'Time' : 'Exercises'}</Text>
                <Text style={styles.value}>
                  {data.durationSec ? formatDurationShort(data.durationSec) : data.exerciseCount}
                </Text>

                {data.top.length > 0 ? (
                  <View style={styles.list}>
                    {data.top.map((t, i) => (
                      <Text key={`${t.name}-${i}`} style={styles.listLine} >
                        {t.name}{t.detail ? `  ·  ${t.detail}` : ''}
                      </Text>
                    ))}
                  </View>
                ) : null}

                {data.prs.length > 0 ? (
                  <View style={styles.list}>
                    <Text style={styles.prTitle}>🏆 {data.prs.length} new personal record{data.prs.length === 1 ? '' : 's'}</Text>
                    {data.prs.slice(0, 3).map((p, i) => (
                      <Text key={i} style={styles.listLine}>{p}</Text>
                    ))}
                  </View>
                ) : null}

                {data.badges.length > 0 ? <Text style={[styles.listLine, styles.gap]}>🎖 {data.badges.join('  ')}</Text> : null}

                <Text style={styles.brand}>FITTRACK AI</Text>
              </View>
            </ViewShot>
          </View>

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

const styles = themedStyles(() => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(5,7,10,0.88)' },
  scroll: { alignItems: 'center', paddingVertical: 60, paddingHorizontal: 20, gap: 14 },
  heading: { color: '#FFFFFF', fontSize: 20, fontWeight: '800', marginBottom: 4 },
  preview: {
    width: 340, borderRadius: 24, paddingVertical: 24, alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)',
  },
  shot: { backgroundColor: 'transparent' },
  card: { width: 296, paddingVertical: 12, paddingHorizontal: 10, alignItems: 'center', backgroundColor: 'transparent' },
  label: { color: '#FFF', fontSize: 17, fontWeight: '700', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 },
  date: { color: '#FFF', fontSize: 13, fontWeight: '600', marginTop: 2, opacity: 0.85, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 },
  gap: { marginTop: 22 },
  value: { color: '#FFF', fontSize: 38, fontWeight: '800', textAlign: 'center', marginTop: 4, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 },
  list: { marginTop: 24, gap: 7, alignItems: 'center', alignSelf: 'stretch' },
  listLine: { color: '#FFF', fontSize: 14, fontWeight: '700', textAlign: 'center', alignSelf: 'stretch', flexShrink: 1, lineHeight: 19, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 },
  prTitle: { color: '#FFF', fontSize: 15, fontWeight: '900', textAlign: 'center', alignSelf: 'stretch', textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 },
  brand: { color: '#FFF', fontSize: 22, fontWeight: '900', letterSpacing: 3, marginTop: 26, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 },
  shareBtn: {
    width: 340, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center',
    backgroundColor: palette.accent, marginTop: 6,
  },
  shareText: { color: '#0B0D12', fontSize: 16, fontWeight: '900' },
  doneBtn: {
    width: 340, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  doneText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  saved: { color: '#858B99', fontSize: 12 },
}));
