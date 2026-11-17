import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

export const CARDIO_TASK = 'FITTRACK_CARDIO_LOCATION_TASK';
const ACTIVE_KEY = '@fittrack_ai_cardio_active_v1';
const HISTORY_KEY = '@fittrack_ai_cardio_history_v1';

export type CardioType = 'Walking' | 'Running' | 'Cycling' | 'Hiking' | 'Treadmill' | 'Indoor cycling';
export type CardioPoint = { latitude: number; longitude: number; timestamp: number; accuracy?: number | null };
export type CardioSession = {
  id: string; type: CardioType; startedAt: number; endedAt?: number;
  elapsedBeforePause: number; pausedAt?: number; isPaused: boolean;
  distanceM: number; points: CardioPoint[]; calories: number;
  /** When step counting starts (the first start, not the latest resume). */
  stepsFrom?: number;
  /** Steps for this session (measured or estimated). */
  steps?: number;
};

const now = () => Date.now();
export const formatDuration = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60]
    .map((n) => String(n).padStart(2, '0')).join(':');
};
export const formatDistance = (meters: number) => meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${Math.round(meters)} m`;
export const formatPace = (meters: number, seconds: number) => {
  if (meters < 20 || seconds <= 0) return '--:--';
  const pace = seconds / 60 / (meters / 1000);
  return `${Math.floor(pace)}:${String(Math.floor((pace % 1) * 60)).padStart(2, '0')}`;
};
function radians(v: number) { return v * Math.PI / 180; }
export function distanceBetween(a: CardioPoint, b: CardioPoint) {
  const dLat = radians(b.latitude - a.latitude), dLon = radians(b.longitude - a.longitude);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

export async function getActiveSession(): Promise<CardioSession | null> {
  try { const raw = await AsyncStorage.getItem(ACTIVE_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
}
export async function saveActiveSession(session: CardioSession | null) {
  if (session) await AsyncStorage.setItem(ACTIVE_KEY, JSON.stringify(session));
  else await AsyncStorage.removeItem(ACTIVE_KEY);
}
export async function getCardioHistory(): Promise<CardioSession[]> {
  try { return JSON.parse((await AsyncStorage.getItem(HISTORY_KEY)) || '[]'); } catch { return []; }
}
export async function saveCompletedSession(session: CardioSession) {
  const history = await getCardioHistory();
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify([session, ...history].slice(0, 100)));
}
export function elapsedSeconds(s: CardioSession, at = now()) {
  return Math.max(0, Math.floor((s.isPaused ? s.elapsedBeforePause : s.elapsedBeforePause + at - (s.pausedAt ?? s.startedAt)) / 1000));
}

// Defined at module scope so the native task can receive locations while the app is backgrounded.
if (Platform.OS !== 'web' && !TaskManager.isTaskDefined(CARDIO_TASK)) {
  TaskManager.defineTask(CARDIO_TASK, async ({ data, error }) => {
    if (error || !data) return;
    const locations = (data as { locations?: Location.LocationObject[] }).locations || [];
    if (!locations.length) return;
    const session = await getActiveSession();
    if (!session || session.isPaused) return;
    let last = session.points[session.points.length - 1];
    for (const loc of locations) {
      const point: CardioPoint = {
        latitude: loc.coords.latitude, longitude: loc.coords.longitude,
        timestamp: loc.timestamp, accuracy: loc.coords.accuracy,
      };
      // Ignore poor fixes and implausible GPS jumps to reduce distance inflation.
      if (point.accuracy != null && point.accuracy > 35) continue;
      if (last) {
        const delta = distanceBetween(last, point);
        const seconds = Math.max(1, (point.timestamp - last.timestamp) / 1000);
        if (delta < 2 || delta / seconds > 12) continue;
        session.distanceM += delta;
      }
      session.points.push(point);
      last = point;
    }
    await saveActiveSession(session);
  });
}

export async function requestCardioPermissions() {
  const foreground = await Location.requestForegroundPermissionsAsync();
  if (!foreground.granted) throw new Error('Location permission is required to record a cardio route.');
  const background = await Location.requestBackgroundPermissionsAsync();
  if (!background.granted) throw new Error('Allow background location to keep recording when your screen is locked.');
}

export async function beginLocationRecording() {
  const started = await Location.hasStartedLocationUpdatesAsync(CARDIO_TASK).catch(() => false);
  if (started) await Location.stopLocationUpdatesAsync(CARDIO_TASK);
  await Location.startLocationUpdatesAsync(CARDIO_TASK, {
    accuracy: Location.Accuracy.BestForNavigation,
    timeInterval: 3000,
    distanceInterval: 5,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    activityType: Location.ActivityType.Fitness,
    ...(Platform.OS === 'android' ? {
      foregroundService: {
        notificationTitle: 'FitTrack AI is recording your workout',
        notificationBody: 'GPS tracking is active. Tap to return to your workout.',
        notificationColor: '#A3E635',
      },
    } : {}),
  });
}
export async function stopLocationRecording() {
  const started = await Location.hasStartedLocationUpdatesAsync(CARDIO_TASK).catch(() => false);
  if (started) await Location.stopLocationUpdatesAsync(CARDIO_TASK);
}

// Broad MET estimates. They are estimates, not measured energy expenditure.
export function estimateCalories(type: CardioType, seconds: number, weightKg = 57, distanceM = 0) {
  const met: Record<CardioType, number> = { Walking: 3.5, Running: 8.3, Cycling: 6.8, Hiking: 6.0, Treadmill: 7.0, 'Indoor cycling': 6.8 };
  const hours = Math.max(0, seconds) / 3600;
  const metEstimate = met[type] * Math.max(35, Math.min(180, weightKg)) * hours;
  // Use a distance cross-check for outdoor activities; avoid overstating short sessions.
  const distanceFactor = type === 'Running' && distanceM > 0 ? distanceM / 1000 * Math.max(0.5, weightKg) : 0;
  return Math.max(0, Math.round(Math.max(metEstimate, distanceFactor)));
}
