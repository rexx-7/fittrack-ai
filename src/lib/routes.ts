import type { CardioType } from '../services/cardio';
import { CAN_SNAP, MAPBOX_TOKEN_VALUE } from './mapConfig';
import { KEYS } from './keys';
import { makeId, readJSON, writeJSON } from './storage';
import { GeoPoint, haversine } from './territory';

export type LatLng = { latitude: number; longitude: number };

export type SavedRoute = {
  id: string;
  name: string;
  type: CardioType;
  createdAt: number;
  distanceM: number;
  /** The full line, including any snapped-to-path detail. */
  path: LatLng[];
};

const asGeo = (p: LatLng): GeoPoint => ({ ...p, timestamp: 0 });

export function pathLength(path: LatLng[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += haversine(asGeo(path[i - 1]), asGeo(path[i]));
  return total;
}

/** A leg from `a` to `b`. Follows real paths when Mapbox is set up, else a straight line. */
export async function legBetween(a: LatLng, b: LatLng, type: CardioType, snap: boolean): Promise<LatLng[]> {
  const straight = [a, b];
  if (!snap || !CAN_SNAP) return straight;

  try {
    const profile = type === 'Cycling' ? 'cycling' : 'walking';
    const coords = `${a.longitude},${a.latitude};${b.longitude},${b.latitude}`;
    const url =
      `https://api.mapbox.com/directions/v5/mapbox/${profile}/${coords}` +
      `?geometries=geojson&overview=full&access_token=${MAPBOX_TOKEN_VALUE}`;
    const res = await fetch(url);
    if (!res.ok) return straight;
    const json = await res.json();
    const line: number[][] | undefined = json?.routes?.[0]?.geometry?.coordinates;
    if (!line || line.length < 2) return straight;
    return line.map(([longitude, latitude]) => ({ latitude, longitude }));
  } catch {
    return straight;
  }
}

export async function loadRoutes(): Promise<SavedRoute[]> {
  const raw = await readJSON<unknown>(KEYS.customRoutes, []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (r): r is SavedRoute =>
      !!r && typeof r.id === 'string' && Array.isArray(r.path) && r.path.length >= 2,
  );
}

export async function saveRoute(
  name: string,
  type: CardioType,
  path: LatLng[],
): Promise<SavedRoute[]> {
  const all = await loadRoutes();
  const route: SavedRoute = {
    id: makeId(),
    name: name.trim() || `Route ${all.length + 1}`,
    type,
    createdAt: Date.now(),
    distanceM: pathLength(path),
    path,
  };
  const next = [route, ...all].slice(0, 50);
  await writeJSON(KEYS.customRoutes, next);
  return next;
}

export async function deleteRoute(id: string): Promise<SavedRoute[]> {
  const next = (await loadRoutes()).filter((r) => r.id !== id);
  await writeJSON(KEYS.customRoutes, next);
  return next;
}
