import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

export type Here = { latitude: number; longitude: number; accuracy: number | null };

/**
 * Where you are right now, for the blue dot. Foreground only: it asks for the
 * normal location permission, not the background one used while recording.
 */
export function useMyLocation(enabled: boolean): Here | null {
  const [here, setHere] = useState<Here | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let sub: Location.LocationSubscription | null = null;
    let alive = true;

    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (!perm.granted || !alive) return;

        const last = await Location.getLastKnownPositionAsync().catch(() => null);
        if (last && alive) {
          setHere({ latitude: last.coords.latitude, longitude: last.coords.longitude, accuracy: last.coords.accuracy });
        }

        sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: 2500, distanceInterval: 4 },
          (loc) => {
            if (!alive) return;
            setHere({ latitude: loc.coords.latitude, longitude: loc.coords.longitude, accuracy: loc.coords.accuracy });
          },
        );
      } catch {
        // No permission or no GPS: the map simply has no blue dot.
      }
    })();

    return () => {
      alive = false;
      sub?.remove();
    };
  }, [enabled]);

  return here;
}
