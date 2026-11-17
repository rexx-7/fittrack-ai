import React, { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Platform, ScrollView, Share, Text, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../components/ui/Haptic';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FocusGate } from '../components/ui/FocusGate';
import ViewShot from 'react-native-view-shot';
import Svg, { Polyline } from 'react-native-svg';
import * as Sharing from 'expo-sharing';
import { GlassCard, GlassButton } from '../components/ui/Glass';
import { CardioMap } from '../components/cardio/CardioMap';
import { Sheet } from '../components/cardio/Sheet';
import { ClaimResult, claimRunOnline } from '../lib/online';
import { countsSteps, loadHeightCm, readSessionSteps } from '../lib/runSteps';
import { buildTerritory } from '../lib/territory';
import { haptic } from '../lib/haptics';
import { allowSleep, keepAwake } from '../lib/awake';
import { KEYS } from '../lib/keys';
import { palette, themedStyles } from '../constants/themes';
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
];
const MUTED = '#858B99';

const stepsText = (n: number) => Math.max(0, Math.round(n)).toLocaleString();
const areaText = (km2: number) => `${km2 >= 10 ? km2.toFixed(1) : km2 >= 0.1 ? km2.toFixed(2) : km2.toFixed(3)} km²`;

/** Territory a finished run covers, worked out from its GPS points (works offline too). */
function runTerritoryOf(run: CardioSession): { areaKm2: number; loops: number } | null {
  if (run.points.length < 5) return null;
  try {
    const t = buildTerritory([{ id: run.id, type: run.type, startedAt: run.startedAt, distanceM: run.distanceM, points: run.points.map(p => ({ ...p })) }], run.startedAt);
    return t.stats.cells > 0 ? { areaKm2: t.stats.areaKm2, loops: t.stats.loops } : null;
  } catch { return null; }
}

const ROUTE_W = 300;
const ROUTE_H = 170;

/** Route as SVG points, drawn at true proportions and centred in the box. */
function routePolyline(points: { latitude: number; longitude: number }[]) {
  if (points.length < 2) return '';
  const meanLat = points.reduce((sum, p) => sum + p.latitude, 0) / points.length;
  const kx = Math.cos((meanLat * Math.PI) / 180);
  const xs = points.map(p => p.longitude * kx), ys = points.map(p => p.latitude);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const pad = 10;
  const scale = Math.min((ROUTE_W - pad * 2) / (maxX - minX || 1e-9), (ROUTE_H - pad * 2) / (maxY - minY || 1e-9));
  const offX = (ROUTE_W - (maxX - minX) * scale) / 2;
  const offY = (ROUTE_H - (maxY - minY) * scale) / 2;
  return points.map((p, i) => `${(offX + (xs[i] - minX) * scale).toFixed(1)},${(offY + (maxY - ys[i]) * scale).toFixed(1)}`).join(' ');
}

/** A smooth, random-looking loop for sessions without GPS. Same session, same shape. */
function sampleRoute(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  const rand = () => { h += 0x6D2B79F5; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = 9 + Math.floor(rand() * 4);
  const phase = rand() * Math.PI * 2;
  const ctrl: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = phase + (i / n) * Math.PI * 2, r = 0.45 + rand() * 0.55;
    ctrl.push([Math.cos(a) * r * 1.25, Math.sin(a) * r]);
  }
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i + n - 1) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
    for (let k = 0; k < 8; k++) {
      const t = k / 8, t2 = t * t, t3 = t2 * t;
      pts.push([0, 1].map(d => 0.5 * ((2 * p1[d]) + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3)) as [number, number]);
    }
  }
  pts.push(pts[0]);
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const pad = 10, scale = Math.min((ROUTE_W - pad * 2) / (maxX - minX), (ROUTE_H - pad * 2) / (maxY - minY));
  const offX = (ROUTE_W - (maxX - minX) * scale) / 2, offY = (ROUTE_H - (maxY - minY) * scale) / 2;
  return pts.map(p => `${(offX + (p[0] - minX) * scale).toFixed(1)},${(offY + (p[1] - minY) * scale).toFixed(1)}`).join(' ');
}

function shareDistanceText(meters: number) { return `${(meters / 1000).toFixed(2)} km`; }
function sharePaceText(meters: number, seconds: number) {
  if (meters < 10 || seconds <= 0) return '--:-- /km';
  const perKm = Math.round(seconds / (meters / 1000));
  return `${Math.floor(perKm / 60)}:${String(perKm % 60).padStart(2, '0')} /km`;
}
function shareSpeedText(meters: number, seconds: number) {
  if (meters <= 0 || seconds <= 0) return '0.0 km/h';
  return `${((meters / 1000) / (seconds / 3600)).toFixed(1)} km/h`;
}
function shareTimeText(seconds: number) {
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), sec = Math.floor(seconds % 60);
  return h > 0 ? `${h}h ${m}m ${sec}s` : `${m}m ${sec}s`;
}

type ShareStat = { label: string; value: string; sub?: string };

/** The small stats under Distance / Pace / Time on the share card, two per row. */
function shareStats(run: CardioSession, territory: { areaKm2: number } | null, taken: number): ShareStat[][] {
  const secs = elapsedSeconds(run, run.endedAt);
  const items: ShareStat[] = [];
  if (countsSteps(run.type)) items.push({ label: 'Steps', value: stepsText(run.steps ?? 0) });
  items.push({ label: 'Calories', value: `${run.calories || 0} kcal` });
  items.push({ label: 'Avg speed', value: shareSpeedText(run.distanceM, secs) });
  if (territory) items.push({ label: 'Territory', value: areaText(territory.areaKm2), sub: taken > 0 ? `${areaText(taken)} taken` : undefined });
  const rows: ShareStat[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return rows;
}

function CardioScreen() {
  const insets = useSafeAreaInsets();
  const [session, setSession] = useState<CardioSession | null>(null);
  const [history, setHistory] = useState<CardioSession[]>([]);
  const [selected, setSelected] = useState<CardioType>('Running');
  const [tick, setTick] = useState(Date.now());
  const [summary, setSummary] = useState<CardioSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [weightKg, setWeightKg] = useState(57);
  const [sheet, setSheet] = useState<'activity' | null>(null);
  const [claimInfo, setClaimInfo] = useState<ClaimResult | null>(null);
  const [runTerritory, setRunTerritory] = useState<{ areaKm2: number; loops: number } | null>(null);
  const [heightCm, setHeightCm] = useState(170);
  const [liveSteps, setLiveSteps] = useState(0);
  const sessionRef = useRef<CardioSession | null>(null);
  const { height: screenH } = useWindowDimensions();
  // ViewShot can't be used as a type in the installed version, so keep the ref loose.
  const shareRef = useRef<any>(null);

  const refresh = useCallback(async () => {
    const [active, past] = await Promise.all([getActiveSession(), getCardioHistory()]);
    setSession(active); setHistory(past);
  }, []);
  useEffect(() => {
    refresh();
    loadHeightCm().then(setHeightCm).catch(() => undefined);
    AsyncStorage.getItem('@fittrack_ai_profile_v1').then(raw => {
      if (!raw) return;
      const profile = JSON.parse(raw);
      const value = Number(profile.currentWeight);
      if (Number.isFinite(value) && value >= 35 && value <= 180) setWeightKg(value);
    }).catch(() => undefined);
    const sync = setInterval(refresh, 4000);
    return () => { clearInterval(sync); };
  }, [refresh]);
  sessionRef.current = session;
  const hasSession = !!session;
  // Steps while moving: from the phone / watch when it can be read, else worked out from distance.
  useEffect(() => {
    if (!hasSession) { setLiveSteps(0); return; }
    let alive = true;
    const update = async () => {
      const cur = sessionRef.current;
      if (!cur) return;
      const n = await readSessionSteps(cur, Date.now(), heightCm).catch(() => 0);
      if (alive) setLiveSteps(n);
    };
    void update();
    const id = setInterval(update, 4000);
    return () => { alive = false; clearInterval(id); };
  }, [hasSession, heightCm]);
  // Keep the screen on during a recording (can be switched off in Profile).
  useEffect(() => {
    if (!hasSession) return;
    let alive = true;
    AsyncStorage.getItem(KEYS.keepAwake)
      .then((v) => {
        if (alive && v !== '0') keepAwake('cardio');
      })
      .catch(() => keepAwake('cardio'));
    return () => {
      alive = false;
      allowSleep('cardio');
    };
  }, [hasSession]);
  useEffect(() => {
    if (!hasSession) return;
    const clock = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(clock);
  }, [hasSession]);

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
        isPaused: false, distanceM: 0, points: [], calories: 0, stepsFrom: Date.now(), steps: 0,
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

    const save = async () => {
      setBusy(true);
      try {
        // Stopping GPS must never block saving the workout.
        if (Platform.OS !== 'web') await stopLocationRecording().catch(() => undefined);
        const endedAt = Date.now();
        const steps = await readSessionSteps(latest, endedAt, heightCm).catch(() => 0);
        const ended: CardioSession = { ...latest, endedAt, elapsedBeforePause: seconds * 1000, isPaused: true, calories: estimateCalories(session.type, seconds, weightKg, session.distanceM), steps };
        await saveCompletedSession(ended); await saveActiveSession(null);
        setSession(null); setClaimInfo(null); setRunTerritory(runTerritoryOf(ended)); setSummary(ended); await refresh();
        // Put this run's ground on the shared map. A network problem must never lose the workout.
        haptic.success();
        claimRunOnline(ended).then((r) => { if (r && r.taken > 0) haptic.success(); setClaimInfo(r); }).catch(() => undefined);
      } catch (e: any) {
        Alert.alert('Could not finish workout', e?.message || 'Please try again.');
      } finally { setBusy(false); }
    };

    // Alert buttons do nothing on web, so use the browser's confirm there.
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || window.confirm('Finish workout? This saves the session to your history.')) await save();
      return;
    }

    Alert.alert('Finish workout?', 'Save this cardio session to your history?', [
      { text: 'Keep going', style: 'cancel' },
      { text: 'Finish', style: 'destructive', onPress: () => { void save(); } },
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
  const tabSpace = 68 + (Platform.OS === 'web' ? 14 : Math.max(insets.bottom - 8, 14)) + 12;
  const renderMetric = (label: string, value: string, sub?: string) => (
    <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text>{sub ? <Text style={styles.metricSub}>{sub}</Text> : null}</View>
  );
  const renderMini = (label: string, value: string) => (
    <View style={styles.mini}><Text style={styles.miniValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>
  );
  const selectedInfo = ACTIVITIES.find(a => a.type === selected);

  // After a workout: the same summary as before, plus what you took on the map.
  if (summary) {
    return (
      <ScrollView style={styles.root} contentContainerStyle={[styles.content, { paddingTop: topPad, paddingBottom: 150 }]} showsVerticalScrollIndicator={false}>
        <View style={styles.header}><View><Text style={styles.eyebrow}>FITTRACK AI</Text><Text style={styles.title}>Cardio</Text><Text style={styles.subtitle}>Track every outdoor move.</Text></View><View style={[styles.liveBadge, { marginRight: 58 }]}><View style={styles.dot} /><Text style={styles.liveText}>GPS READY</Text></View></View>
        <>
          <View style={styles.sharePreview}>
            <ViewShot ref={shareRef} options={{ format: 'png', quality: 1 }} style={styles.shareCanvas}>
              <View style={styles.shareInner}>
                <Text style={styles.shareLabel}>Distance</Text>
                <Text style={styles.shareValue}>{shareDistanceText(summary.distanceM)}</Text>
                <Text style={[styles.shareLabel, styles.shareGap]}>Pace</Text>
                <Text style={styles.shareValue}>{sharePaceText(summary.distanceM, elapsedSeconds(summary, summary.endedAt))}</Text>
                <Text style={[styles.shareLabel, styles.shareGap]}>Time</Text>
                <Text style={styles.shareValue}>{shareTimeText(elapsedSeconds(summary, summary.endedAt))}</Text>
                {shareStats(summary, runTerritory, claimInfo ? claimInfo.takenKm2 : 0).map((pair, i) => (
                  <View key={i} style={styles.shareRow}>
                    {pair.map(c => (
                      <View key={c.label} style={styles.shareCol}>
                        <Text style={styles.shareLabel}>{c.label}</Text>
                        <Text style={styles.shareValueSmall}>{c.value}</Text>
                        {c.sub ? <Text style={styles.shareSub}>{c.sub}</Text> : null}
                      </View>
                    ))}
                  </View>
                ))}
                <View style={styles.shareRoute}><Svg width="100%" height="100%" viewBox={`0 0 ${ROUTE_W} ${ROUTE_H}`} preserveAspectRatio="xMidYMid meet"><Polyline points={summary.points.length > 1 ? routePolyline(summary.points) : sampleRoute(summary.id)} fill="none" stroke={palette.accent} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></Svg></View>
                <Text style={styles.shareDate}>{new Date(summary.startedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
                <Text style={styles.shareBrand}>FITTRACK AI</Text>
              </View>
            </ViewShot>
          </View>
          <GlassCard style={styles.summaryCard}>
            <Text style={styles.sectionTitle}>Workout complete</Text>
            <View style={styles.metricsGrid}>{renderMetric('DISTANCE', formatDistance(summary.distanceM))}{renderMetric('DURATION', formatDuration(elapsedSeconds(summary, summary.endedAt))) }{renderMetric('AVG PACE', formatPace(summary.distanceM, elapsedSeconds(summary, summary.endedAt)))}{renderMetric('CALORIES', `${summary.calories} kcal`, 'Estimated')}{countsSteps(summary.type) ? renderMetric('STEPS', stepsText(summary.steps ?? 0)) : null}{runTerritory ? renderMetric('TERRITORY', areaText(runTerritory.areaKm2)) : null}</View>
            <GlassButton title="Share workout card" onPress={shareWorkout} style={styles.primaryButton} />
            <GlassButton title="Back to cardio" variant="clear" onPress={() => setSummary(null)} style={styles.secondaryButton} />
          </GlassCard>
        </>
        {runTerritory ? (
          <GlassCard style={styles.summaryCard}>
            <Text style={styles.sectionTitle}>Territory</Text>
            <Text style={styles.heroText}>
              {areaText(runTerritory.areaKm2)} covered by this {summary.type.toLowerCase()}
              {runTerritory.loops > 0 ? ` · ${runTerritory.loops} loop${runTerritory.loops === 1 ? '' : 's'} closed` : ''}
              {claimInfo && claimInfo.takenKm2 > 0 ? `. ${areaText(claimInfo.takenKm2)} taken from other players.` : '.'}
            </Text>
          </GlassCard>
        ) : null}
      </ScrollView>
    );
  }

  const activityGrid = (
    <>
      <Text style={styles.heroText}>Track your outdoor sessions, see your stats and share the effort.</Text>
      <View style={styles.activityGrid}>{ACTIVITIES.map(item => {
        const active = selected === item.type;
        return <Pressable key={item.type} onPress={() => { setSelected(item.type); setSheet(null); }} style={[styles.activity, active && styles.activityActive]}><Text style={styles.activityEmoji}>{item.emoji}</Text><Text style={[styles.activityName, active && { color: palette.accent }]}>{item.type}</Text><Text style={styles.activityDetail}>{item.detail}</Text>{active ? <View style={styles.selectedMark}><Text style={{ color: '#0B0D12', fontWeight: '900' }}>✓</Text></View> : null}</Pressable>;
      })}</View>
      <Text style={styles.permissionNote}>Outdoor activities use GPS. Allow precise location and background location when prompted.</Text>
      {history.length > 0 ? <View style={styles.historySection}><Text style={styles.sectionTitle}>Recent cardio</Text>{history.slice(0, 5).map(item => <View key={item.id} style={styles.historyItem}><View style={styles.historyRow}><View><Text style={styles.historyName}>{item.type}</Text><Text style={styles.historyDate}>{new Date(item.startedAt).toLocaleDateString()}</Text></View><View style={{ alignItems: 'flex-end' }}><Text style={styles.historyDistance}>{formatDistance(item.distanceM)}</Text><Text style={styles.historyDate}>{countsSteps(item.type) && item.steps ? `${stepsText(item.steps)} steps · ` : ''}{item.calories} kcal · {formatDuration(elapsedSeconds(item, item.endedAt))}</Text></View></View></View>)}</View> : null}
    </>
  );

  return (
    <View style={styles.screen}>
      <CardioMap
        session={session}
        activity={session ? session.type : selected}
        topInset={topPad}
        tabSpace={tabSpace}
        panelHeight={session ? 285 : 130}
      >
        {(ctx) => session ? (
          <GlassCard style={styles.activeCard} intensity={60}>
            <View style={styles.activeTop}><Text style={styles.activeType}>{ACTIVITIES.find(a => a.type === session.type)?.emoji} {session.type}</Text><View style={[styles.recordingBadge, session.isPaused && styles.pausedBadge]}><View style={[styles.dot, session.isPaused && { backgroundColor: '#FBBF24' }]} /><Text style={styles.liveText}>{session.isPaused ? 'PAUSED' : 'RECORDING'}</Text></View></View>
            <Text style={styles.timerSmall}>{formatDuration(seconds)}</Text><Text style={styles.timerLabel}>ELAPSED TIME</Text>
            <View style={styles.miniRow}>{renderMini('KM', (session.distanceM / 1000).toFixed(2))}{renderMini('PACE / KM', pace)}{countsSteps(session.type) ? renderMini('STEPS', stepsText(liveSteps)) : renderMini('SPEED', `${avgSpeed.toFixed(1)} km/h`)}{renderMini('KCAL', `${calories}`)}</View>
            <Text style={styles.gpsNote}>{Platform.OS === 'web' ? 'Web preview: GPS recording is unavailable.' : `${session.points.length} GPS points recorded · Keep location permission enabled for background tracking.`}</Text>
            <View style={styles.actions}>
              {session.isPaused ? <GlassButton title="Resume" onPress={resume} style={styles.actionButton} disabled={busy} /> : <GlassButton title="Pause" onPress={pause} variant="clear" style={styles.actionButton} />}
              <GlassButton title={busy ? 'Finishing…' : 'Finish'} onPress={finish} style={[styles.actionButton, styles.finishInline]} disabled={busy} />
            </View>
          </GlassCard>
        ) : (
          <View style={{ gap: 10 }}>
            <View style={styles.chipRow}>
              <Pressable onPress={() => setSheet('activity')} style={styles.activityChip} accessibilityRole="button" accessibilityLabel="Choose activity">
                <Text style={styles.activityChipText}>{selectedInfo?.emoji} {selected} ▾</Text>
              </Pressable>
              {ctx.followName ? (
                <Pressable onPress={ctx.clearFollow} style={styles.activityChip} accessibilityRole="button" accessibilityLabel="Stop following route">
                  <Text style={styles.activityChipText}>↝ {ctx.followName} ✕</Text>
                </Pressable>
              ) : null}
            </View>
            <View style={styles.idleRow}>
              <Pressable onPress={ctx.openRoutes} style={styles.routesBtn} accessibilityRole="button">
                <Text style={styles.routesText}>⌇ Routes</Text>
              </Pressable>
              <Pressable haptic="medium" onPress={start} disabled={busy} style={[styles.startBtn, busy && { opacity: 0.6 }]} accessibilityRole="button">
                <Text style={styles.startText}>{busy ? 'Preparing GPS…' : '▶ Start'}</Text>
              </Pressable>
            </View>
          </View>
        )}
      </CardioMap>

      {sheet === 'activity' && !session ? (
        <Sheet title="Choose activity" bottom={tabSpace} maxHeight={Math.max(300, screenH - tabSpace - topPad - 20)} onClose={() => setSheet(null)}>
          {activityGrid}
        </Sheet>
      ) : null}
    </View>
  );
}

const styles = themedStyles(() => ({
  root: { flex: 1, backgroundColor: 'transparent' }, content: { paddingHorizontal: 20, gap: 16, width: '100%', maxWidth: 760, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }, eyebrow: { color: palette.accent, fontSize: 11, fontWeight: '800', letterSpacing: 2, marginBottom: 8 }, title: { color: '#FFFFFF', fontSize: 30, fontWeight: '800' }, subtitle: { color: MUTED, fontSize: 14, marginTop: 8 },
  liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 30, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: palette.alpha(0.10), borderWidth: 1, borderColor: palette.alpha(0.28) }, dot: { width: 7, height: 7, borderRadius: 8, backgroundColor: palette.accent }, liveText: { color: palette.accentLight, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  hero: { padding: 22 }, heroEyebrow: { color: palette.accent, fontSize: 10, fontWeight: '900', letterSpacing: 2 }, heroTitle: { color: '#FFF', fontSize: 25, fontWeight: '900', marginTop: 10 }, heroText: { color: MUTED, fontSize: 13, lineHeight: 20, marginTop: 7 },
  sectionTitle: { color: '#FFF', fontSize: 18, fontWeight: '800', marginTop: 4 }, activityGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, activity: { width: '48%', minHeight: 116, padding: 14, borderRadius: 19, borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', backgroundColor: 'rgba(255,255,255,0.045)', position: 'relative' }, activityActive: { borderColor: palette.alpha(0.65), backgroundColor: palette.alpha(0.09) }, activityEmoji: { fontSize: 25 }, activityName: { color: '#FFF', fontSize: 14, fontWeight: '800', marginTop: 8 }, activityDetail: { color: MUTED, fontSize: 10, marginTop: 3 }, selectedMark: { position: 'absolute', top: 10, right: 10, width: 20, height: 20, borderRadius: 10, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' },
  startButton: { minHeight: 54, borderRadius: 18, marginTop: 3 }, permissionNote: { color: MUTED, fontSize: 11, lineHeight: 17, textAlign: 'center', paddingHorizontal: 8 },
  activeCard: { padding: 20 }, activeTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, activeType: { color: '#FFF', fontWeight: '800', fontSize: 16 }, recordingBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8, borderRadius: 20, backgroundColor: palette.alpha(0.1) }, pausedBadge: { backgroundColor: 'rgba(251,191,36,0.10)' }, timer: { color: '#FFF', fontSize: 54, fontWeight: '900', letterSpacing: -2, textAlign: 'center', marginTop: 28 }, timerLabel: { color: MUTED, textAlign: 'center', fontSize: 10, letterSpacing: 2, fontWeight: '800', marginTop: 2 }, metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 26, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.09)', paddingTop: 18 }, metric: { width: '50%', paddingVertical: 12 }, metricValue: { color: '#FFF', fontSize: 24, fontWeight: '900' }, metricLabel: { color: MUTED, fontSize: 9, fontWeight: '900', letterSpacing: 1.3, marginTop: 4 }, metricSub: { color: MUTED, fontSize: 10, marginTop: 2 }, gpsNote: { color: MUTED, fontSize: 10, lineHeight: 16, marginTop: 8 }, actions: { flexDirection: 'row', gap: 10, marginTop: 18 }, actionButton: { flex: 1, minHeight: 50 }, finishButton: { marginTop: 10, minHeight: 50, backgroundColor: 'rgba(248,113,113,0.14)' },
  summaryCard: { padding: 18 }, primaryButton: { minHeight: 52, marginTop: 14 }, secondaryButton: { minHeight: 48, marginTop: 9 }, sharePreview: { borderRadius: 24, paddingVertical: 24, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)' }, shareCanvas: { backgroundColor: 'transparent' }, shareInner: { width: 270, paddingVertical: 20, alignItems: 'center', backgroundColor: 'transparent' }, shareLabel: { color: '#FFF', fontSize: 17, fontWeight: '700', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 }, shareGap: { marginTop: 22 }, shareValue: { color: '#FFF', fontSize: 38, fontWeight: '800', textAlign: 'center', marginTop: 4, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 }, shareRoute: { width: 190, height: 112, marginTop: 30 }, shareBrand: { color: '#FFF', fontSize: 22, fontWeight: '900', letterSpacing: 3, marginTop: 26, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 },
  historySection: { gap: 10, marginTop: 10 }, historyItem: { padding: 14 }, historyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, historyName: { color: '#FFF', fontWeight: '800', fontSize: 14 }, historyDate: { color: MUTED, fontSize: 10, marginTop: 4 }, historyDistance: { color: palette.accent, fontWeight: '900', fontSize: 16 },
  screen: { flex: 1 },
  chipRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  activityChip: { height: 36, paddingHorizontal: 14, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(10,12,18,0.86)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  activityChipText: { color: '#FFF', fontSize: 13, fontWeight: '800' },
  idleRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  routesBtn: { height: 58, paddingHorizontal: 22, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(10,12,18,0.9)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  routesText: { color: '#FFF', fontSize: 15, fontWeight: '800' },
  startBtn: { flex: 1, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.accent },
  startText: { color: '#0B0D12', fontSize: 17, fontWeight: '900' },
  timerSmall: { color: '#FFF', fontSize: 40, fontWeight: '900', letterSpacing: -1, textAlign: 'center', marginTop: 10 },
  miniRow: { flexDirection: 'row', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.09)' },
  mini: { flex: 1, alignItems: 'center' },
  miniValue: { color: '#FFF', fontSize: 16, fontWeight: '900' },
  finishInline: { backgroundColor: 'rgba(248,113,113,0.14)' },
  shareRow: { flexDirection: 'row', alignSelf: 'stretch', marginTop: 18, justifyContent: 'space-around' },
  shareCol: { alignItems: 'center' },
  shareValueSmall: { color: '#FFF', fontSize: 22, fontWeight: '800', marginTop: 3, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 },
  shareSub: { color: '#FFF', fontSize: 12, fontWeight: '700', marginTop: 2, opacity: 0.9, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 },
  shareDate: { color: '#FFF', fontSize: 13, fontWeight: '600', marginTop: 16, opacity: 0.9, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 },
}));

export default function CardioScreenGated() {
  return (
    <FocusGate>
      <CardioScreen />
    </FocusGate>
  );
}
