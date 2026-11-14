/**
 * Where the map pictures come from. Set ONE of these in .env / Vercel:
 *
 *   EXPO_PUBLIC_MAPBOX_TOKEN   Mapbox public token (pk.…). Dark style, like Intvl.
 *   EXPO_PUBLIC_MAP_TILE_URL   Any {z}/{x}/{y} tile URL (overrides Mapbox).
 *
 * With neither set the map still works: it draws a plain grid with your
 * territory on it, just without streets.
 */
import { LOCAL_CONFIG } from './localConfig';

const MAPBOX_TOKEN = process.env.EXPO_PUBLIC_MAPBOX_TOKEN || LOCAL_CONFIG.mapboxToken;
const CUSTOM_TILES = process.env.EXPO_PUBLIC_MAP_TILE_URL || '';
const MAPBOX_STYLE = process.env.EXPO_PUBLIC_MAPBOX_STYLE || 'mapbox/dark-v11';

export const MAP_TILE_URL: string | undefined = CUSTOM_TILES
  ? CUSTOM_TILES
  : MAPBOX_TOKEN
    ? `https://api.mapbox.com/styles/v1/${MAPBOX_STYLE}/tiles/256/{z}/{x}/{y}@2x?access_token=${MAPBOX_TOKEN}`
    : undefined;

export const MAP_ATTRIBUTION: string = CUSTOM_TILES
  ? process.env.EXPO_PUBLIC_MAP_ATTRIBUTION || '© OpenStreetMap contributors'
  : MAPBOX_TOKEN
    ? '© Mapbox © OpenStreetMap'
    : '';

/** Used for snapping custom routes to real paths. Needs the Mapbox token. */
export const MAPBOX_TOKEN_VALUE = MAPBOX_TOKEN;
export const CAN_SNAP = MAPBOX_TOKEN.length > 0;
