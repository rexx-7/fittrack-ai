import React, { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ViewShot from 'react-native-view-shot';
import Svg, { Polyline } from 'react-native-svg';
import * as Sharing from 'expo-sharing';
import { GlassCard, GlassButton } from '../components/ui/Glass';
import {
  beginLocationRecording, CardioSession, CardioType, elapsedSeconds, estimateCalories,
  formatDistance, formatDuration, formatPace, getActiveSession, getCardioHistory,
  requestCardioPermissions, saveActiveSession, saveCompletedSession, stopLocationRecording,
} from '../services/cardio';

const ACTIVITIES: { type: CardioType; emoji: string; detail: string }[] = [
  { type: 'Walking', emoji: '🚶', detail: 'Outdoor walk' },
  { type: 'Running', emoji: '🏃', detail: 'Outdoor run' },
  { type: 'Cycling', emoji: '🚴', detail: 'Outdoor ride' },
  { type: 'Hiking', emoji: '🥾', detail: 'Trails & climbs' },
  { type: 'Treadmill', emoji: '🏃‍♂️', detail: 'Indoor run' },
  { type: 'Indoor cycling', emoji: '🚴‍♀️', detail: 'Stationary bike' },
];
const LIME = '#A3E635';
const MUTED = '#858B99';

function routePolyline(points: { latitude: number; longitude: number }[]) {
  if (points.length < 2) return '';
  const lats = points.map(p => p.latitude), lngs = points.map(p => p.longitude);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  return points.map(p => {
    const x = 12 + ((p.longitude - minLng) / (maxLng - minLng || 1)) * 276;
    const y = 10 + (1 - (p.latitude - minLat) / (maxLat - minLat || 1)) * 72;
    return `${x},${y}`;
  }).join(' ');
}

export default function CardioScreen() {
  const insets = useSafeAreaInsets();
  const [session, setSession] = useState<CardioSession | null>(null);
  const [history, setHistory] = useState<CardioSession[]>([]);
  const [selected, setSelected] = useState<CardioType>('Running');
  const [tick, setTick] = useState(Date.now());
  const [summary, setSummary] = useState<CardioSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [weightKg, setWeightKg] = useState(57);
  const shareRef = useRef<ViewShot>(null);

  const refresh = useCallback(async () => {
    const [active, past] = await Promise.all([getActiveSession(), getCardioHistory()]);
    setSession(active); setHistory(past);
  }, []);
  useEffect(() => {
    refresh();
    AsyncStorage.getItem('@fittrack_ai_profile_v1').then(raw => {
      if (!raw) return;
      const profile = JSON.parse(raw);
      const value = Number(profile.currentWeight);
      if (Number.isFinite(value) && value >= 35 && value <= 180) setWeightKg(value);
    }).catch(() => undefined);
    const clock = setInterval(() => setTick(Date.now()), 1000);
    const sync = setInterval(refresh, 4000);
    return () => { clearInterval(clock); clearInterval(sync); };
  }, [refresh]);

  const seconds = session ? elapsedSeconds(session, tick) : 0;
  const calories = session ? estimateCalories(session.type, seconds, weightKg, session.distanceM) : 0;
  const pace = session ? formatPace(session.distanceM, seconds) : '--:--';
  const avgSpeed = session && seconds > 0 ? (session.distanceM / 1000) / (seconds / 3600) : 0;

  const start = async () => {
    if (selected === 'Treadmill' || selected === 'Indoor cycling') {
      Alert.alert('Indoor mode', 'Indoor GPS is usually inaccurate. This first version records time and estimated calories; distance can be added manually in the workout summary.');
    }
    setBusy(true);
    try {
      if (Platform.OS !== 'web' && selected !== 'Treadmill' && selected !== 'Indoor cycling') await requestCardioPermissions();
      const fresh: CardioSession = {
        id: `${Date.now()}`, type: selected, startedAt: Date.now(), elapsedBeforePause: 0,
        isPaused: false, distanceM: 0, points: [], calories: 0,
      };
      await saveActiveSession(fresh);
      setSession(fresh);
      if (Platform.OS !== 'web' && selected !== 'Treadmill' && selected !== 'Indoor cycling') await beginLocationRecording();
    } catch (e: any) {
      await saveActiveSession(null);
      Alert.alert('Could not start tracking', e?.message || 'Please check location permissions and try again.');
      setSession(null);
    } finally { setBusy(false); }
  };

  const pause = async () => {
    if (!session) return;
    const latest = await getActiveSession() || session;
    const next = { ...latest, elapsedBeforePause: seconds * 1000, pausedAt: Date.now(), isPaused: true };
    await saveActiveSession(next); setSession(next);
    if (Platform.OS !== 'web') await stopLocationRecording();
  };
  const resume = async () => {
    if (!session) return;
    setBusy(true);
    try {
      if (Platform.OS !== 'web' && session.type !== 'Treadmill' && session.type !== 'Indoor cycling') await beginLocationRecording();
      const next = { ...session, startedAt: Date.now(), pausedAt: undefined, isPaused: false };
      await saveActiveSession(next); setSession(next);
    } catch (e: any) { Alert.alert('Unable to resume', e?.message || 'Check location permissions.'); }
    finally { setBusy(false); }
  };
  const finish = async () => {
    if (!session) return;
    const latest = await getActiveSession() || session;
    Alert.alert('Finish workout?', 'Save this cardio session to your history?', [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Finish', style: 'destructive', onPress: async () => {
        setBusy(true);
        try {
          if (Platform.OS !== 'web') await stopLocationRecording();
          const ended: CardioSession = { ...latest, endedAt: Date.now(), elapsedBeforePause: seconds * 1000, isPaused: true, calories: estimateCalories(session.type, seconds, weightKg, session.distanceM) };
          await saveCompletedSession(ended); await saveActiveSession(null);
          setSession(null); setSummary(ended); await refresh();
        } finally { setBusy(false); }
      } },
    ]);
  };
  const shareWorkout = async () => {
    try {
      if (!shareRef.current) return;
      const uri = await shareRef.current?.capture();
      if (!uri) throw new Error('Share image could not be captured.');
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share your FitTrack AI workout' });
      else await Share.share({ message: `${summary?.type}: ${formatDistance(summary?.distanceM || 0)} • ${formatDuration(elapsedSeconds(summary!, summary?.endedAt))} • ${summary?.calories || 0} kcal — FitTrack AI` });
    } catch { Alert.alert('Sharing unavailable', 'Could not create the share image on this device.'); }
  };

  const topPad = Math.max(insets.top, 18) + 12;
  const renderMetric = (label: string, value: string, sub?: string) => (
    <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text>{sub ? <Text style={styles.metricSub}>{sub}</Text> : null}</View>
  );

  return (
    <ScrollView style={styles.root} contentContainerStyle={[styles.content, { paddingTop: topPad, paddingBottom: 150 }]} showsVerticalScrollIndicator={false}>
      <View style={styles.header}><View><Text style={styles.eyebrow}>FITTRACK AI / TRAINING</Text><Text style={styles.title}>Cardio</Text></View><View style={styles.liveBadge}><View style={styles.dot} /><Text style={styles.liveText}>GPS READY</Text></View></View>

      {summary ? (
        <>
          <ViewShot ref={shareRef} options={{ format: 'png', quality: 1 }} style={styles.shareCanvas}>
            <View style={styles.shareInner}>
              <Text style={styles.shareBrand}>FITTRACK <Text style={{ color: LIME }}>AI</Text></Text>
              <Text style={styles.shareType}>{ACTIVITIES.find(a => a.type === summary.type)?.emoji} {summary.type.toUpperCase()}</Text>
              <Text style={styles.shareDistance}>{formatDistance(summary.distanceM)}</Text>
              <Text style={styles.shareCaption}>DISTANCE</Text>
              {summary.points.length > 1 ? <View style={styles.routePreview}><Svg width="100%" height="92" viewBox="0 0 300 92" preserveAspectRatio="xMidYMid meet"><Polyline points={routePolyline(summary.points)} fill="none" stroke={LIME} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></Svg></View> : null}
              <View style={styles.shareStats}><View><Text style={styles.shareStat}>{formatDuration(elapsedSeconds(summary, summary.endedAt))}</Text><Text style={styles.shareCaption}>TIME</Text></View><View><Text style={styles.shareStat}>{formatPace(summary.distanceM, elapsedSeconds(summary, summary.endedAt))}</Text><Text style={styles.shareCaption}>PACE / KM</Text></View><View><Text style={styles.shareStat}>{summary.calories}</Text><Text style={styles.shareCaption}>KCAL</Text></View></View>
              <Text style={styles.shareFooter}>SHOW UP. MOVE FORWARD.</Text>
            </View>
          </ViewShot>
          <GlassCard style={styles.summaryCard}>
            <Text style={styles.sectionTitle}>Workout complete</Text>
            <View style={styles.metricsGrid}>{renderMetric('DISTANCE', formatDistance(summary.distanceM))}{renderMetric('DURATION', formatDuration(elapsedSeconds(summary, summary.endedAt))) }{renderMetric('AVG PACE', formatPace(summary.distanceM, elapsedSeconds(summary, summary.endedAt)))}{renderMetric('CALORIES', `${summary.calories} kcal`, 'Estimated')}</View>
            <GlassButton title="Share workout card" onPress={shareWorkout} style={styles.primaryButton} />
            <GlassButton title="Back to cardio" variant="clear" onPress={() => setSummary(null)} style={styles.secondaryButton} />
          </GlassCard>
        </>
      ) : session ? (
        <GlassCard style={styles.activeCard}>
          <View style={styles.activeTop}><Text style={styles.activeType}>{ACTIVITIES.find(a => a.type === session.type)?.emoji} {session.type}</Text><View style={[styles.recordingBadge, session.isPaused && styles.pausedBadge]}><View style={[styles.dot, session.isPaused && { backgroundColor: '#FBBF24' }]} /><Text style={styles.liveText}>{session.isPaused ? 'PAUSED' : 'RECORDING'}</Text></View></View>
          <Text style={styles.timer}>{formatDuration(seconds)}</Text><Text style={styles.timerLabel}>ELAPSED TIME</Text>
          <View style={styles.metricsGrid}>{renderMetric('DISTANCE', formatDistance(session.distanceM))}{renderMetric('PACE / KM', pace)}{renderMetric('SPEED', `${avgSpeed.toFixed(1)} km/h`)}{renderMetric('CALORIES', `${calories} kcal`, 'Estimated')}</View>
          <Text style={styles.gpsNote}>{Platform.OS === 'web' ? 'Web preview: GPS recording is unavailable.' : `${session.points.length} GPS points recorded · Keep location permission enabled for background tracking.`}</Text>
          <View style={styles.actions}>{session.isPaused ? <GlassButton title="Resume" onPress={resume} style={styles.actionButton} disabled={busy} /> : <GlassButton title="Pause" onPress={pause} variant="clear" style={styles.actionButton} />}</View>
          <GlassButton title={busy ? 'Finishing…' : 'Finish workout'} onPress={finish} style={styles.finishButton} disabled={busy} />
        </GlassCard>
      ) : (
        <>
          <GlassCard style={styles.hero}>
            <Text style={styles.heroEyebrow}>YOUR NEXT MOVE</Text><Text style={styles.heroTitle}>Make every move count.</Text><Text style={styles.heroText}>Track your outdoor sessions, see your stats and share the effort.</Text>
          </GlassCard>
          <Text style={styles.sectionTitle}>Choose activity</Text>
          <View style={styles.activityGrid}>{ACTIVITIES.map(item => {
            const active = selected === item.type;
            return <Pressable key={item.type} onPress={() => setSelected(item.type)} style={[styles.activity, active && styles.activityActive]}><Text style={styles.activityEmoji}>{item.emoji}</Text><Text style={[styles.activityName, active && { color: LIME }]}>{item.type}</Text><Text style={styles.activityDetail}>{item.detail}</Text>{active ? <View style={styles.selectedMark}><Text style={{ color: '#0B0D12', fontWeight: '900' }}>✓</Text></View> : null}</Pressable>;
          })}</View>
          <GlassButton title={busy ? 'Preparing GPS…' : `Start ${selected.toLowerCase()}`} onPress={start} disabled={busy} style={styles.startButton} />
          <Text style={styles.permissionNote}>Outdoor activities use GPS. Allow precise location and background location when prompted. Indoor modes record time and estimated calories in this initial release.</Text>
        </>
      )}

      {!session && history.length > 0 ? <View style={styles.historySection}><Text style={styles.sectionTitle}>Recent cardio</Text>{history.slice(0, 5).map(item => <GlassCard key={item.id} style={styles.historyItem}><View style={styles.historyRow}><View><Text style={styles.historyName}>{item.type}</Text><Text style={styles.historyDate}>{new Date(item.startedAt).toLocaleDateString()}</Text></View><View style={{ alignItems: 'flex-end' }}><Text style={styles.historyDistance}>{formatDistance(item.distanceM)}</Text><Text style={styles.historyDate}>{item.calories} kcal · {formatDuration(elapsedSeconds(item, item.endedAt))}</Text></View></View></GlassCard>)}</View> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' }, content: { paddingHorizontal: 20, gap: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }, eyebrow: { color: MUTED, fontSize: 10, letterSpacing: 2, fontWeight: '800' }, title: { color: '#FFFFFF', fontSize: 34, fontWeight: '900', marginTop: 4 },
  liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 30, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: 'rgba(163,230,53,0.10)', borderWidth: 1, borderColor: 'rgba(163,230,53,0.28)' }, dot: { width: 7, height: 7, borderRadius: 8, backgroundColor: LIME }, liveText: { color: '#D8F99A', fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  hero: { padding: 22 }, heroEyebrow: { color: LIME, fontSize: 10, fontWeight: '900', letterSpacing: 2 }, heroTitle: { color: '#FFF', fontSize: 25, fontWeight: '900', marginTop: 10 }, heroText: { color: MUTED, fontSize: 13, lineHeight: 20, marginTop: 7 },
  sectionTitle: { color: '#FFF', fontSize: 18, fontWeight: '800', marginTop: 4 }, activityGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, activity: { width: '48%', minHeight: 116, padding: 14, borderRadius: 19, borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', backgroundColor: 'rgba(255,255,255,0.045)', position: 'relative' }, activityActive: { borderColor: 'rgba(163,230,53,0.65)', backgroundColor: 'rgba(163,230,53,0.09)' }, activityEmoji: { fontSize: 25 }, activityName: { color: '#FFF', fontSize: 14, fontWeight: '800', marginTop: 8 }, activityDetail: { color: MUTED, fontSize: 10, marginTop: 3 }, selectedMark: { position: 'absolute', top: 10, right: 10, width: 20, height: 20, borderRadius: 10, backgroundColor: LIME, alignItems: 'center', justifyContent: 'center' },
  startButton: { minHeight: 54, borderRadius: 18, marginTop: 3 }, permissionNote: { color: MUTED, fontSize: 11, lineHeight: 17, textAlign: 'center', paddingHorizontal: 8 },
  activeCard: { padding: 20 }, activeTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, activeType: { color: '#FFF', fontWeight: '800', fontSize: 16 }, recordingBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8, borderRadius: 20, backgroundColor: 'rgba(163,230,53,0.1)' }, pausedBadge: { backgroundColor: 'rgba(251,191,36,0.10)' }, timer: { color: '#FFF', fontSize: 54, fontWeight: '900', letterSpacing: -2, textAlign: 'center', marginTop: 28 }, timerLabel: { color: MUTED, textAlign: 'center', fontSize: 10, letterSpacing: 2, fontWeight: '800', marginTop: 2 }, metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 26, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.09)', paddingTop: 18 }, metric: { width: '50%', paddingVertical: 12 }, metricValue: { color: '#FFF', fontSize: 24, fontWeight: '900' }, metricLabel: { color: MUTED, fontSize: 9, fontWeight: '900', letterSpacing: 1.3, marginTop: 4 }, metricSub: { color: MUTED, fontSize: 10, marginTop: 2 }, gpsNote: { color: MUTED, fontSize: 10, lineHeight: 16, marginTop: 8 }, actions: { flexDirection: 'row', gap: 10, marginTop: 18 }, actionButton: { flex: 1, minHeight: 50 }, finishButton: { marginTop: 10, minHeight: 50, backgroundColor: 'rgba(248,113,113,0.14)' },
  summaryCard: { padding: 18 }, primaryButton: { minHeight: 52, marginTop: 14 }, secondaryButton: { minHeight: 48, marginTop: 9 }, shareCanvas: { backgroundColor: '#0B0D12', borderRadius: 24, overflow: 'hidden' }, shareInner: { padding: 25, minHeight: 300, justifyContent: 'center' }, shareBrand: { color: '#FFF', fontSize: 13, fontWeight: '900', letterSpacing: 2 }, shareType: { color: MUTED, fontSize: 12, fontWeight: '800', marginTop: 25, letterSpacing: 1.5 }, shareDistance: { color: '#FFF', fontSize: 48, fontWeight: '900', marginTop: 4 }, shareCaption: { color: MUTED, fontSize: 9, fontWeight: '900', letterSpacing: 1.5, marginTop: 3 }, routePreview: { marginTop: 14, borderRadius: 14, backgroundColor: '#151A22', padding: 8, overflow: 'hidden' }, shareStats: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#30343D', marginTop: 24, paddingTop: 18 }, shareStat: { color: '#FFF', fontSize: 18, fontWeight: '900' }, shareFooter: { color: LIME, fontSize: 9, fontWeight: '900', letterSpacing: 2, marginTop: 26 },
  historySection: { gap: 10, marginTop: 10 }, historyItem: { padding: 14 }, historyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, historyName: { color: '#FFF', fontWeight: '800', fontSize: 14 }, historyDate: { color: MUTED, fontSize: 10, marginTop: 4 }, historyDistance: { color: LIME, fontWeight: '900', fontSize: 16 },
});
