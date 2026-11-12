import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FocusGate } from '../components/ui/FocusGate';
import ViewShot from 'react-native-view-shot';
import Svg, { Polyline } from 'react-native-svg';
import * as Sharing from 'expo-sharing';
import { GlassCard, GlassButton } from '../components/ui/Glass';
import { TerritoryMap } from '../components/ui/TerritoryMap';
import { buildTerritory, fitView, haversine, normalizeRoutes, project, View as MapView, GeoPoint } from '../lib/territory';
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
  { type: 'Treadmill', emoji: '🏃‍♂️', detail: 'Indoor run' },
  { type: 'Indoor cycling', emoji: '🚴‍♀️', detail: 'Stationary bike' },
];
const MUTED = '#858B99';
// OpenStreetMap raster tiles keep the map visible without requiring a paid map key.
const MAP_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const MAP_ATTRIBUTION = '© OpenStreetMap contributors';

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
function shareTimeText(seconds: number) {
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), sec = Math.floor(seconds % 60);
  return h > 0 ? `${h}h ${m}m ${sec}s` : `${m}m ${sec}s`;
}

function CardioScreen() {
  const insets = useSafeAreaInsets();
  const windowSize = useWindowDimensions();
  const mapHeight = Math.max(520, windowSize.height - insets.top - insets.bottom - 72);
  const [session, setSession] = useState<CardioSession | null>(null);
  const [history, setHistory] = useState<CardioSession[]>([]);
  const [selected, setSelected] = useState<CardioType>('Running');
  const [tick, setTick] = useState(Date.now());
  const [summary, setSummary] = useState<CardioSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [routeMode, setRouteMode] = useState(false);
  const [draftRoute, setDraftRoute] = useState<GeoPoint[]>([]);
  const [savedRouteCount, setSavedRouteCount] = useState(0);
  const [weightKg, setWeightKg] = useState(57);
  // Show a real street map immediately; use Raipur as a neutral initial map centre
  // until the user starts GPS tracking and their actual route is available.
  const [mapView, setMapView] = useState<MapView>(() => { const centre = project(21.2514, 81.6296); return { cx: centre.x, cy: centre.y, zoom: 14 }; });
  const [mapFocusKey, setMapFocusKey] = useState(0);
  // ViewShot can't be used as a type in the installed version, so keep the ref loose.
  const shareRef = useRef<any>(null);

  const refresh = useCallback(async () => {
    const [active, past] = await Promise.all([getActiveSession(), getCardioHistory()]);
    setSession(active); setHistory(past);
  }, []);
  useEffect(() => {
    refresh();
    AsyncStorage.getItem('@fittrack_ai_custom_routes_v1').then(raw => { if (raw) setSavedRouteCount((JSON.parse(raw) as any[]).length); }).catch(() => undefined);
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

  const mapTerritory = useMemo(() => {
    const source = session ? [...history, session] : history;
    return buildTerritory(normalizeRoutes(source), tick);
  }, [history, session, tick]);
  const mapSignature = `${mapTerritory.stats.runs}:${mapTerritory.stats.cells}`;
  useEffect(() => {
    if (mapTerritory.bounds) {
      // Keep the map framed around the user's recorded territory as it grows.
      setMapView((current) => mapTerritory.stats.runs > 0 && mapFocusKey === 0
        ? fitView(mapTerritory.bounds!, 340, 300)
        : current);
      setMapFocusKey((key) => key + 1);
    }
  }, [mapSignature]);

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

    const save = async () => {
      setBusy(true);
      try {
        // Stopping GPS must never block saving the workout.
        if (Platform.OS !== 'web') await stopLocationRecording().catch(() => undefined);
        const ended: CardioSession = { ...latest, endedAt: Date.now(), elapsedBeforePause: seconds * 1000, isPaused: true, calories: estimateCalories(session.type, seconds, weightKg, session.distanceM) };
        await saveCompletedSession(ended); await saveActiveSession(null);
        setSession(null); setSummary(ended); await refresh();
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

  const topPad = Math.max(insets.top, 18) + 10;
  const renderMetric = (label: string, value: string) => (
    <View style={styles.metric}><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricLabel}>{label}</Text></View>
  );
  const addRoutePoint = (point: GeoPoint) => setDraftRoute(points => [...points, point]);
  const saveCustomRoute = async () => {
    if (draftRoute.length < 2) { Alert.alert('Add more points', 'Tap at least two points on the map to create a route.'); return; }
    try {
      const key = '@fittrack_ai_custom_routes_v1';
      const raw = await AsyncStorage.getItem(key);
      const routes = raw ? JSON.parse(raw) : [];
      routes.push({ id: `${Date.now()}`, name: `Route ${routes.length + 1}`, points: draftRoute, distanceM: draftRouteDistanceM, createdAt: Date.now() });
      await AsyncStorage.setItem(key, JSON.stringify(routes));
      setSavedRouteCount(routes.length); setRouteMode(false); setDraftRoute([]);
      Alert.alert('Route saved', 'Your custom route is saved on this device.');
    } catch { Alert.alert('Could not save route', 'Please try again.'); }
  };
  const activityChoices: CardioType[] = ['Running', 'Walking', 'Cycling'];
  const draftRouteDistanceM = useMemo(() => draftRoute.slice(1).reduce((total, point, index) => total + haversine(draftRoute[index], point), 0), [draftRoute]);
  const draftRouteKm = (draftRouteDistanceM / 1000).toFixed(2);

  return (
    <View style={styles.fullRoot}>
      <TerritoryMap
        territory={mapTerritory} view={mapView} onViewChange={setMapView} now={tick}
        selectedRunId={null} focusRequest={null} height={mapHeight}
        tileTemplate={MAP_TILE_URL} attribution={MAP_ATTRIBUTION}
        draftRoute={routeMode ? draftRoute : []} onMapTap={routeMode ? addRoutePoint : undefined}
      />
      <View pointerEvents="box-none" style={styles.mapOverlay}>
        <View style={[styles.mapTopBar, { marginTop: topPad }]}>
          <View style={styles.mapTitlePill}><Text style={styles.eyebrow}>FITTRACK AI</Text><Text style={styles.title}>Cardio</Text><Text style={styles.mapCaption}>Explore · Plan · Move</Text></View>
          <View style={styles.liveBadge}><View style={styles.dot} /><Text style={styles.liveText}>GPS READY</Text></View>
        </View>

        {routeMode ? (
          <View style={styles.routeHint}><Text style={styles.routeHintTitle}>CUSTOM ROUTE</Text><Text style={styles.routeHintText}>Tap the map to add route points · {draftRoute.length} points</Text></View>
        ) : null}

        <View style={[styles.bottomPanel, { marginBottom: Math.max(insets.bottom - 8, 14) + 80, paddingBottom: 10 }]}>
          {summary ? (
            <View style={styles.sessionPanel}>
              <Text style={styles.panelTitle}>Workout complete 🎉</Text>
              <ViewShot ref={shareRef} options={{ format: 'png', quality: 0.95 }}>
                <View style={styles.shareCard}>
                  <Text style={styles.shareBrand}>FITTRACK AI</Text>
                  <Text style={styles.shareActivity}>{ACTIVITIES.find(a => a.type === summary.type)?.emoji} {summary.type} completed</Text>
                  <Text style={styles.shareDistance}>{formatDistance(summary.distanceM)}</Text>
                  <Text style={styles.shareCaption}>DISTANCE</Text>
                  <View style={styles.shareStatsRow}>
                    <View><Text style={styles.shareStatValue}>{formatDuration(elapsedSeconds(summary, summary.endedAt))}</Text><Text style={styles.shareCaption}>DURATION</Text></View>
                    <View><Text style={styles.shareStatValue}>{formatPace(summary.distanceM, elapsedSeconds(summary, summary.endedAt))}</Text><Text style={styles.shareCaption}>PACE / KM</Text></View>
                    <View><Text style={styles.shareStatValue}>{summary.calories}</Text><Text style={styles.shareCaption}>KCAL</Text></View>
                  </View>
                  <Text style={styles.shareFooter}>Move better. Get stronger.</Text>
                </View>
              </ViewShot>
              <View style={styles.actionRow}>
                <Pressable style={styles.secondaryAction} onPress={shareWorkout}><Text style={styles.secondaryActionText}>↗ SHARE CARD</Text></Pressable>
                <Pressable style={styles.primaryAction} onPress={() => setSummary(null)}><Text style={styles.primaryActionText}>DONE</Text></Pressable>
              </View>
            </View>
          ) : session ? (
            <View style={styles.sessionPanel}>
              <View style={styles.activeTop}><Text style={styles.panelTitle}>{ACTIVITIES.find(a => a.type === session.type)?.emoji} {session.type}</Text><Text style={styles.liveText}>{session.isPaused ? 'PAUSED' : 'RECORDING'}</Text></View>
              <Text style={styles.timer}>{formatDuration(seconds)}</Text>
              <View style={styles.metricsGrid}>{renderMetric('DISTANCE', formatDistance(session.distanceM))}{renderMetric('PACE / KM', pace)}{renderMetric('SPEED', `${avgSpeed.toFixed(1)} km/h`)}{renderMetric('CALORIES', `${calories} kcal`)}</View>
              <View style={styles.actionRow}>
                <Pressable style={styles.secondaryAction} onPress={session.isPaused ? resume : pause} disabled={busy}><Text style={styles.secondaryActionText}>{session.isPaused ? 'RESUME' : 'PAUSE'}</Text></Pressable>
                <Pressable style={styles.dangerAction} onPress={finish} disabled={busy}><Text style={styles.primaryActionText}>{busy ? 'SAVING…' : 'FINISH'}</Text></Pressable>
              </View>
            </View>
          ) : routeMode ? (
            <View style={styles.sessionPanel}>
              <View style={styles.routeHeader}><View><Text style={styles.panelTitle}>Build your route</Text><Text style={styles.panelSub}>Tap the map to add waypoints · {draftRoute.length} points</Text></View><View style={styles.routeDistanceBadge}><Text style={styles.routeDistanceValue}>{draftRouteKm}</Text><Text style={styles.routeDistanceUnit}>KM</Text></View></View>
              <Text style={styles.panelSub}>Estimated straight-line distance between your waypoints. Actual road distance may be longer.</Text>
              <View style={styles.actionRow}>
                <Pressable style={styles.secondaryAction} onPress={() => setDraftRoute(points => points.slice(0, -1))}><Text style={styles.secondaryActionText}>UNDO POINT</Text></Pressable>
                <Pressable style={styles.secondaryAction} onPress={() => setDraftRoute([])}><Text style={styles.secondaryActionText}>CLEAR</Text></Pressable>
                <Pressable style={styles.primaryAction} onPress={saveCustomRoute}><Text style={styles.primaryActionText}>SAVE ROUTE · {draftRouteKm} KM</Text></Pressable>
              </View>
              <Pressable onPress={() => { setRouteMode(false); setDraftRoute([]); }} style={styles.cancelRoute}><Text style={styles.secondaryActionText}>CANCEL ROUTE</Text></Pressable>
            </View>
          ) : (
            <View style={styles.sessionPanel}>
              <View style={styles.panelTopLine}><View><Text style={styles.panelTitle}>Ready to move?</Text><Text style={styles.panelSub}>{mapTerritory.stats.cells} territory cells · {savedRouteCount} saved routes</Text></View><Text style={styles.mapCount}>{mapTerritory.stats.runs} RUNS</Text></View>
              <View style={styles.activityChips}>{activityChoices.map(type => {
                const item = ACTIVITIES.find(a => a.type === type)!; const active = selected === type;
                return <Pressable key={type} onPress={() => setSelected(type)} style={[styles.activityChip, active && styles.activityChipActive]}><Text style={styles.activityChipText}>{item.emoji} {type}</Text></Pressable>;
              })}</View>
              <View style={styles.actionRow}>
                <Pressable style={styles.secondaryAction} onPress={() => { setRouteMode(true); setDraftRoute([]); }}><Text style={styles.secondaryActionText}>＋ CREATE ROUTE</Text></Pressable>
                <Pressable style={styles.primaryAction} onPress={start} disabled={busy}><Text style={styles.primaryActionText}>{busy ? 'STARTING…' : `▶ START ${selected.toUpperCase()}`}</Text></Pressable>
              </View>
              <Text style={styles.panelFootnote}>GPS tracking starts when you press Start. Custom routes are saved on this device.</Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = themedStyles(() => ({
  fullRoot: { flex: 1, backgroundColor: '#080B11' },
  mapOverlay: { ...StyleSheet.absoluteFillObject, justifyContent: 'space-between' },
  mapTopBar: { paddingHorizontal: 16, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  mapTitlePill: { backgroundColor: 'rgba(8,11,17,0.88)', borderRadius: 18, paddingHorizontal: 15, paddingVertical: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  routeHint: { alignSelf: 'center', marginTop: 12, backgroundColor: 'rgba(8,11,17,0.92)', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14, borderWidth: 1, borderColor: palette.alpha(0.5) },
  routeHintTitle: { color: palette.accent, fontSize: 11, fontWeight: '900', letterSpacing: 1.5, textAlign: 'center' },
  routeHintText: { color: '#FFF', fontSize: 11, marginTop: 4 },
  bottomPanel: { paddingHorizontal: 12, paddingTop: 10 },
  sessionPanel: { backgroundColor: 'rgba(10,13,20,0.94)', borderRadius: 23, padding: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
  panelTitle: { color: '#FFF', fontSize: 18, fontWeight: '900' },
  panelSub: { color: MUTED, fontSize: 11, marginTop: 4 },
  panelTopLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  activityChips: { flexDirection: 'row', gap: 8, marginTop: 15 },
  activityChip: { flex: 1, minHeight: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)' },
  activityChipActive: { backgroundColor: palette.alpha(0.16), borderColor: palette.accent },
  activityChipText: { color: '#FFF', fontSize: 11, fontWeight: '800' },
  actionRow: { flexDirection: 'row', gap: 9, marginTop: 14 },
  primaryAction: { flex: 1, minHeight: 48, borderRadius: 15, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  primaryActionText: { color: '#10140A', fontSize: 12, fontWeight: '900' },
  secondaryAction: { flex: 1, minHeight: 46, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  secondaryActionText: { color: '#FFF', fontSize: 10, fontWeight: '900' },
  dangerAction: { flex: 1, minHeight: 46, borderRadius: 14, backgroundColor: '#B94343', alignItems: 'center', justifyContent: 'center' },
  cancelRoute: { alignSelf: 'center', padding: 10, marginTop: 3 },
  routeHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  routeDistanceBadge: { minWidth: 76, borderRadius: 14, paddingVertical: 7, paddingHorizontal: 10, alignItems: 'center', backgroundColor: palette.alpha(0.13), borderWidth: 1, borderColor: palette.alpha(0.45) },
  routeDistanceValue: { color: palette.accent, fontSize: 20, fontWeight: '900' },
  routeDistanceUnit: { color: '#FFF', fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  shareCard: { marginTop: 14, borderRadius: 18, padding: 18, alignItems: 'center', backgroundColor: '#101923', borderWidth: 1, borderColor: 'rgba(163,230,53,0.4)' },
  shareBrand: { color: '#A3E635', fontSize: 12, fontWeight: '900', letterSpacing: 3 },
  shareActivity: { color: '#D7DEE8', fontSize: 12, fontWeight: '800', marginTop: 12 },
  shareDistance: { color: '#FFFFFF', fontSize: 38, fontWeight: '900', marginTop: 4 },
  shareCaption: { color: '#9AA6B5', fontSize: 8, fontWeight: '900', letterSpacing: 1.2, marginTop: 3 },
  shareStatsRow: { width: '100%', flexDirection: 'row', justifyContent: 'space-around', marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)' },
  shareStatValue: { color: '#FFFFFF', fontSize: 13, fontWeight: '900', textAlign: 'center' },
  shareFooter: { color: '#A3E635', fontSize: 9, fontWeight: '800', marginTop: 16 },
  panelFootnote: { color: MUTED, fontSize: 9, textAlign: 'center', marginTop: 10 },
  root: { flex: 1, backgroundColor: 'transparent' }, content: { paddingHorizontal: 20, gap: 16, width: '100%', maxWidth: 760, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }, eyebrow: { color: palette.accent, fontSize: 11, fontWeight: '800', letterSpacing: 2, marginBottom: 8 }, title: { color: '#FFFFFF', fontSize: 30, fontWeight: '800' }, subtitle: { color: MUTED, fontSize: 14, marginTop: 8 },
  liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 30, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: palette.alpha(0.10), borderWidth: 1, borderColor: palette.alpha(0.28) }, dot: { width: 7, height: 7, borderRadius: 8, backgroundColor: palette.accent }, liveText: { color: palette.accentLight, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  mapSection: { gap: 8 }, mapHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, mapCaption: { color: MUTED, fontSize: 11, marginTop: 3 }, mapCount: { color: palette.accent, fontSize: 12, fontWeight: '900' }, mapFootnote: { color: MUTED, fontSize: 9, textAlign: 'right' }, mapEmpty: { color: MUTED, fontSize: 11, lineHeight: 16 },
  hero: { padding: 22 }, heroEyebrow: { color: palette.accent, fontSize: 10, fontWeight: '900', letterSpacing: 2 }, heroTitle: { color: '#FFF', fontSize: 25, fontWeight: '900', marginTop: 10 }, heroText: { color: MUTED, fontSize: 13, lineHeight: 20, marginTop: 7 },
  sectionTitle: { color: '#FFF', fontSize: 18, fontWeight: '800', marginTop: 4 }, activityGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, activity: { width: '48%', minHeight: 116, padding: 14, borderRadius: 19, borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', backgroundColor: 'rgba(255,255,255,0.045)', position: 'relative' }, activityActive: { borderColor: palette.alpha(0.65), backgroundColor: palette.alpha(0.09) }, activityEmoji: { fontSize: 25 }, activityName: { color: '#FFF', fontSize: 14, fontWeight: '800', marginTop: 8 }, activityDetail: { color: MUTED, fontSize: 10, marginTop: 3 }, selectedMark: { position: 'absolute', top: 10, right: 10, width: 20, height: 20, borderRadius: 10, backgroundColor: palette.accent, alignItems: 'center', justifyContent: 'center' },
  startButton: { minHeight: 54, borderRadius: 18, marginTop: 3 }, permissionNote: { color: MUTED, fontSize: 11, lineHeight: 17, textAlign: 'center', paddingHorizontal: 8 },
  activeCard: { padding: 20 }, activeTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, activeType: { color: '#FFF', fontWeight: '800', fontSize: 16 }, recordingBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8, borderRadius: 20, backgroundColor: palette.alpha(0.1) }, pausedBadge: { backgroundColor: 'rgba(251,191,36,0.10)' }, timer: { color: '#FFF', fontSize: 54, fontWeight: '900', letterSpacing: -2, textAlign: 'center', marginTop: 28 }, timerLabel: { color: MUTED, textAlign: 'center', fontSize: 10, letterSpacing: 2, fontWeight: '800', marginTop: 2 }, metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 26, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.09)', paddingTop: 18 }, metric: { width: '50%', paddingVertical: 12 }, metricValue: { color: '#FFF', fontSize: 24, fontWeight: '900' }, metricLabel: { color: MUTED, fontSize: 9, fontWeight: '900', letterSpacing: 1.3, marginTop: 4 }, metricSub: { color: MUTED, fontSize: 10, marginTop: 2 }, gpsNote: { color: MUTED, fontSize: 10, lineHeight: 16, marginTop: 8 }, actions: { flexDirection: 'row', gap: 10, marginTop: 18 }, actionButton: { flex: 1, minHeight: 50 }, finishButton: { marginTop: 10, minHeight: 50, backgroundColor: 'rgba(248,113,113,0.14)' },
  summaryCard: { padding: 18 }, primaryButton: { minHeight: 52, marginTop: 14 }, secondaryButton: { minHeight: 48, marginTop: 9 }, sharePreview: { borderRadius: 24, paddingVertical: 24, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)' }, shareCanvas: { backgroundColor: 'transparent' }, shareInner: { width: 270, paddingVertical: 20, alignItems: 'center', backgroundColor: 'transparent' }, shareLabel: { color: '#FFF', fontSize: 17, fontWeight: '700', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 }, shareGap: { marginTop: 22 }, shareValue: { color: '#FFF', fontSize: 38, fontWeight: '800', textAlign: 'center', marginTop: 4, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 }, shareRoute: { width: 190, height: 112, marginTop: 30 }, shareBrand: { color: '#FFF', fontSize: 22, fontWeight: '900', letterSpacing: 3, marginTop: 26, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 },
  historySection: { gap: 10, marginTop: 10 }, historyItem: { padding: 14 }, historyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, historyName: { color: '#FFF', fontWeight: '800', fontSize: 14 }, historyDate: { color: MUTED, fontSize: 10, marginTop: 4 }, historyDistance: { color: palette.accent, fontWeight: '900', fontSize: 16 },
}));

export default function CardioScreenGated() {
  return (
    <FocusGate>
      <CardioScreen />
    </FocusGate>
  );
}
