import { KEYS } from './keys';
import { LOCAL_CONFIG } from './localConfig';
import { readJSON, writeJSON } from './storage';
import { CellInfo, buildTerritory, cellCenter, cellKey } from './territory';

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
const URL_BASE = (process.env.EXPO_PUBLIC_SUPABASE_URL || LOCAL_CONFIG.supabaseUrl).trim().replace(/\/$/, '');
const ANON = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || LOCAL_CONFIG.supabaseAnonKey).trim();

export const ONLINE_CONFIGURED = URL_BASE.length > 0 && ANON.length > 0;

export const PLAYER_COLORS = [
  '#F87171', '#FB923C', '#FBBF24', '#34D399', '#22D3EE', '#60A5FA', '#A78BFA', '#F472B6',
];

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

export type LeaderRow = { ownerId: string; name: string; color: string; cells: number };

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
export async function savePlayer(name: string, color: string, existing: Player | null): Promise<Player> {
  const player: Player = {
    id: existing?.id ?? newPlayerId(),
    name: name.trim().slice(0, 20) || 'Runner',
    color,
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
  return rows.map((r) => ({ ownerId: r.owner_id, name: r.name, color: r.color, cells: Number(r.cells) }));
}

/* ------------------------------- claiming --------------------------------- */

export type ClaimResult = { total: number; taken: number };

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
  if (!ONLINE_CONFIGURED || list.length === 0) return { total: 0, taken: 0 };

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
  return { total, taken };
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
  return claimCells(player, keys);
}
