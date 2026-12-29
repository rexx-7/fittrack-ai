import { KEYS } from './keys';
import { LOCAL_CONFIG } from './localConfig';
import { readJSON, writeJSON } from './storage';
import { CellInfo, RouteInput, XY, buildTerritory, cellAreaM2, cellCenter, cellKey, project, unproject } from './territory';

/**
 * Shared territory, so players can see and take each other's ground.
 * Backed by Supabase over plain HTTPS (no extra package). Set in .env / Vercel:
 *
 *   EXPO_PUBLIC_SUPABASE_URL        https://xxxx.supabase.co
 *   EXPO_PUBLIC_SUPABASE_ANON_KEY   the project's anon (public) key
 *
 * and run supabase/territory.sql once in the Supabase SQL editor.
 * Without these the Cardio map still works, in solo mode.
 */
export const URL_BASE = (process.env.EXPO_PUBLIC_SUPABASE_URL || LOCAL_CONFIG.supabaseUrl).trim().replace(/\/$/, '');
export const ANON = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || LOCAL_CONFIG.supabaseAnonKey).trim();

export const ONLINE_CONFIGURED = URL_BASE.length > 0 && ANON.length > 0;

function hslToHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const v = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(v * 255).toString(16).padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`.toUpperCase();
}

/** 72 colours: 24 hues at three lightness levels. */
export const PLAYER_COLORS = [0.66, 0.54, 0.76].flatMap((l) =>
  Array.from({ length: 24 }, (_, i) => hslToHex(i * 15, 0.85, l)),
);

/** A random colour no other player has, falling back to any colour. */
async function pickColor(): Promise<string> {
  let taken = new Set<string>();
  if (ONLINE_CONFIGURED) {
    try {
      const res = await fetch(`${URL_BASE}/rest/v1/players?select=color&limit=5000`, { headers: headers() });
      if (res.ok) {
        const rows = (await res.json()) as { color: string }[];
        taken = new Set(rows.map((r) => String(r.color).toUpperCase()));
      }
    } catch {
      // joining still works without the list
    }
  }
  const free = PLAYER_COLORS.filter((c) => !taken.has(c));
  const pool = free.length ? free : PLAYER_COLORS;
  return pool[Math.floor(Math.random() * pool.length)];
}

export type Player = { id: string; name: string; color: string };

export type OnlineCell = {
  key: string;
  q: number;
  r: number;
  x: number;
  y: number;
  ownerId: string;
  name: string;
  color: string;
  claimedAt: number;
};

export type LeaderRow = {
  ownerId: string;
  name: string;
  color: string;
  cells: number;
  /** Everything this player ran that has a saved route. */
  distanceM: number;
  durationSec: number;
  runs: number;
};

function headers(extra?: Record<string, string>) {
  return {
    apikey: ANON,
    Authorization: `Bearer ${ANON}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

async function rpc<T>(name: string, body: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${URL_BASE}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw new Error(`No connection to ${URL_BASE || 'the server'} (check EXPO_PUBLIC_SUPABASE_URL)`);
  }
  if (!res.ok) {
    let detail = '';
    try {
      const j = await res.json();
      detail = j?.message || j?.hint || j?.error || '';
    } catch {
      // no body
    }
    throw new Error(`${name}: ${res.status} ${detail}`.trim());
  }
  // Some functions return nothing, so the body can be empty.
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

/* ------------------------------ identity ---------------------------------- */

export async function getPlayer(): Promise<Player | null> {
  const p = await readJSON<Player | null>(KEYS.player, null);
  return p && typeof p.id === 'string' && typeof p.name === 'string' ? p : null;
}

function newPlayerId(): string {
  return `p_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** Creates or updates this phone's player and registers it online. */
export async function savePlayer(name: string, existing: Player | null): Promise<Player> {
  const player: Player = {
    id: existing?.id ?? newPlayerId(),
    name: name.trim().slice(0, 20) || 'Runner',
    color: existing?.color ?? (await pickColor()),
  };
  if (ONLINE_CONFIGURED) {
    await rpc('upsert_player', { p_id: player.id, p_name: player.name, p_color: player.color });
  }
  await writeJSON(KEYS.player, player);
  return player;
}

/* ------------------------------- reading ---------------------------------- */

type CellRow = {
  q: number;
  r: number;
  owner_id: string;
  claimed_at: number;
  players: { name: string; color: string } | null;
};

/** Everyone's cells inside a q/r window (at most `limit`). */
export async function fetchCells(
  range: { q0: number; q1: number; r0: number; r1: number },
  limit = 4000,
): Promise<OnlineCell[]> {
  if (!ONLINE_CONFIGURED) return [];

  const url =
    `${URL_BASE}/rest/v1/cells?select=q,r,owner_id,claimed_at,players(name,color)` +
    `&q=gte.${range.q0}&q=lte.${range.q1}&r=gte.${range.r0}&r=lte.${range.r1}&limit=${limit}`;

  const res = await fetch(url, { headers: headers() });
  if (!res.ok) throw new Error(`cells failed (${res.status})`);
  const rows = (await res.json()) as CellRow[];

  return rows.map((row) => {
    const m = cellCenter({ q: row.q, r: row.r });
    return {
      key: cellKey(row.q, row.r),
      q: row.q,
      r: row.r,
      x: m.x,
      y: m.y,
      ownerId: row.owner_id,
      name: row.players?.name ?? 'Runner',
      color: row.players?.color ?? '#94A3B8',
      claimedAt: Number(row.claimed_at) || 0,
    };
  });
}

export async function fetchLeaderboard(): Promise<LeaderRow[]> {
  if (!ONLINE_CONFIGURED) return [];
  const res = await fetch(`${URL_BASE}/rest/v1/leaderboard?select=*&order=cells.desc&limit=10`, {
    headers: headers(),
  });
  if (!res.ok) return [];
  const rows = (await res.json()) as { owner_id: string; name: string; color: string; cells: number }[];
  const totals = new Map<string, { distanceM: number; durationSec: number; runs: number }>();
  try {
    const tr = await fetch(`${URL_BASE}/rest/v1/run_routes?select=owner_id,distance_m,duration_s&limit=5000`, { headers: headers() });
    if (tr.ok) {
      ((await tr.json()) as { owner_id: string; distance_m: number; duration_s: number }[]).forEach((r) => {
        const t = totals.get(r.owner_id) ?? { distanceM: 0, durationSec: 0, runs: 0 };
        t.distanceM += Number(r.distance_m) || 0;
        t.durationSec += Number(r.duration_s) || 0;
        t.runs += 1;
        totals.set(r.owner_id, t);
      });
    }
  } catch {
    // totals are optional
  }
  return rows.map((r) => {
    const t = totals.get(r.owner_id);
    return {
      ownerId: r.owner_id,
      name: r.name,
      color: r.color,
      cells: Number(r.cells),
      distanceM: t ? t.distanceM : 0,
      durationSec: t ? t.durationSec : 0,
      runs: t ? t.runs : 0,
    };
  });
}

/* ------------------------------- claiming --------------------------------- */

/** `areaKm2` / `takenKm2` are the real-world size of what was claimed / taken. */
export type ClaimResult = { total: number; taken: number; areaKm2: number; takenKm2: number };

/**
 * Claims cells for a player. Any cell someone else held becomes yours
 * ("taken"). Sent in batches so a long run doesn't make one huge request.
 */
export async function claimCells(player: Player, cells: Iterable<CellInfo | string>): Promise<ClaimResult> {
  const list: { q: number; r: number }[] = [];
  for (const c of cells) {
    if (typeof c === 'string') {
      const [q, r] = c.split(',').map(Number);
      list.push({ q, r });
    } else {
      list.push({ q: c.q, r: c.r });
    }
  }
  if (!ONLINE_CONFIGURED || list.length === 0) return { total: 0, taken: 0, areaKm2: 0, takenKm2: 0 };

  let total = 0;
  let taken = 0;
  for (let i = 0; i < list.length; i += 1500) {
    const out = await rpc<{ total: number; taken: number }>('claim_cells', {
      p_player: player.id,
      p_cells: list.slice(i, i + 1500),
    });
    total += Number(out.total) || 0;
    taken += Number(out.taken) || 0;
  }

  let areaM2 = 0;
  list.forEach((c) => {
    areaM2 += cellAreaM2(cellCenter(c).y);
  });
  const takenKm2 = total > 0 ? ((areaM2 / list.length) * taken) / 1e6 : 0;
  return { total, taken, areaKm2: areaM2 / 1e6, takenKm2 };
}

/** How many cells a player holds in total (null if it can't be read). */
export async function fetchOwnerCells(ownerId: string): Promise<number | null> {
  if (!ONLINE_CONFIGURED) return null;
  try {
    const res = await fetch(`${URL_BASE}/rest/v1/cells?select=q&owner_id=eq.${encodeURIComponent(ownerId)}`, {
      headers: headers({ Prefer: 'count=exact', Range: '0-0' }),
    });
    if (!res.ok) return null;
    const range = res.headers.get('content-range') || '';
    const total = Number(range.split('/')[1]);
    return Number.isFinite(total) ? total : null;
  } catch {
    return null;
  }
}

/* ------------------------------- drawing ---------------------------------- */

/** How bright another player's cell is, by age (same 7 / 21 day rule as your own). */
export function freshnessOpacity(claimedAt: number, now: number): number {
  const days = (now - claimedAt) / 86400000;
  if (days <= 7) return 0.55;
  if (days <= 21) return 0.32;
  return 0.16;
}

/** Claims the cells a finished GPS run passed through (and looped around). Null if not set up or not joined. */
export async function claimRunOnline(run: {
  id: string;
  type: string;
  startedAt: number;
  distanceM: number;
  points: { latitude: number; longitude: number; timestamp: number; accuracy?: number | null }[];
}): Promise<ClaimResult | null> {
  if (!ONLINE_CONFIGURED) return null;
  const player = await getPlayer();
  if (!player || run.points.length < 5) return null;

  const t = buildTerritory([run], run.startedAt);
  const keys = t.runs[0]?.cells ?? [];
  if (keys.length === 0) return null;
  // Save the shape of the run too, so everyone sees the territory as it was really covered.
  void uploadRunRoute(player, run, t.runs[0]).catch(() => undefined);
  return claimCells(player, keys);
}

/* ---------------------------- route outlines ------------------------------ */

/** A run as other players see it: the route you took and the loops you closed. */
export type OnlineRoute = {
  id: string;
  ownerId: string;
  name: string;
  color: string;
  type: string;
  startedAt: number;
  distanceM: number;
  durationSec: number;
  path: XY[];
  loopPolys: XY[][];
};

type RouteRow = {
  id: string;
  owner_id: string;
  name: string;
  color: string;
  type: string;
  started_at: number;
  distance_m: number;
  duration_s: number;
  path: [number, number][];
  loops: [number, number][][];
};

const toLL = (p: XY): [number, number] => {
  const ll = unproject(p.x, p.y);
  return [Math.round(ll.latitude * 1e5) / 1e5, Math.round(ll.longitude * 1e5) / 1e5];
};
const fromLL = (p: [number, number]): XY => project(p[0], p[1]);

/** What last went wrong with route sharing, shown on the map so it can be fixed. */
export const routeDebug = { upload: '', fetch: '' };

const SYNCED_KEY = '@fittrack_synced_routes_v1';

async function markSynced(id: string) {
  const done = await readJSON<string[]>(SYNCED_KEY, []);
  if (!done.includes(id)) await writeJSON(SYNCED_KEY, [...done, id].slice(-500));
}

async function uploadRunRoute(
  player: Player,
  run: { id: string; type: string; startedAt: number; distanceM: number },
  result: { path: XY[]; loopPolys: XY[][]; durationSec: number } | undefined,
): Promise<boolean> {
  if (!result || result.path.length < 2) return false;
  const path = result.path.map(toLL);
  const lats = path.map((p) => p[0]);
  const lngs = path.map((p) => p[1]);
  const body = {
    id: run.id,
    owner_id: player.id,
    name: player.name,
    color: player.color,
    type: run.type,
    started_at: run.startedAt,
    distance_m: Math.round(run.distanceM),
    duration_s: result.durationSec,
    min_lat: Math.min(...lats),
    max_lat: Math.max(...lats),
    min_lng: Math.min(...lngs),
    max_lng: Math.max(...lngs),
    path,
    loops: result.loopPolys.map((poly) => poly.map(toLL)),
  };
  const res = await fetch(`${URL_BASE}/rest/v1/run_routes`, {
    method: 'POST',
    headers: headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    routeDebug.upload = `Upload failed (${res.status}) ${text.slice(0, 140)}`;
    console.warn('run_routes upload failed', res.status, text);
    return false;
  }
  routeDebug.upload = '';
  await markSynced(run.id);
  return true;
}

/**
 * Uploads runs saved on this device that others can't see yet, so everyone gets to see
 * the real path of past runs too. Returns how many were uploaded.
 */
export async function syncLocalRoutes(runs: RouteInput[]): Promise<number> {
  if (!ONLINE_CONFIGURED) return 0;
  const player = await getPlayer();
  if (!player) return 0;
  const done = new Set(await readJSON<string[]>(SYNCED_KEY, []));
  if (runs.length === 0) routeDebug.upload = 'No runs are saved on this device, so there is nothing to share from here.';
  const todo = runs.filter((r) => !done.has(r.id) && r.points.length >= 5).slice(-30);
  let sent = 0;
  for (const run of todo) {
    try {
      const t = buildTerritory([run], run.startedAt);
      if (await uploadRunRoute(player, run, t.runs[0])) sent += 1;
    } catch {
      // try again next time
    }
  }
  return sent;
}

/** Routes of everyone that touch the visible area. Empty if the routes table isn't set up. */
export async function fetchRoutes(box: { minLat: number; maxLat: number; minLng: number; maxLng: number }): Promise<OnlineRoute[]> {
  if (!ONLINE_CONFIGURED) return [];
  try {
    const url =
      `${URL_BASE}/rest/v1/run_routes?select=id,owner_id,name,color,type,started_at,distance_m,duration_s,path,loops` +
      `&max_lat=gte.${box.minLat}&min_lat=lte.${box.maxLat}&max_lng=gte.${box.minLng}&min_lng=lte.${box.maxLng}` +
      `&order=started_at.desc&limit=250`;
    const res = await fetch(url, { headers: headers() });
    if (!res.ok) {
      routeDebug.fetch = `Reading routes failed (${res.status}) ${(await res.text().catch(() => '')).slice(0, 140)}`;
      return [];
    }
    routeDebug.fetch = '';
    const rows = (await res.json()) as RouteRow[];
    return rows.map((r) => ({
      id: r.id,
      ownerId: r.owner_id,
      name: r.name || 'Runner',
      color: r.color || '#94A3B8',
      type: r.type,
      startedAt: Number(r.started_at) || 0,
      distanceM: Number(r.distance_m) || 0,
      durationSec: Number(r.duration_s) || 0,
      path: (r.path || []).map(fromLL),
      loopPolys: (r.loops || []).map((poly) => poly.map(fromLL)),
    }));
  } catch {
    return [];
  }
}
