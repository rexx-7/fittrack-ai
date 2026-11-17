/**
 * Territory game logic (solo preview). Pure functions: no React, no storage.
 *
 * How claiming works
 *  - The world is split into hexagonal cells (a fixed-size grid in Web
 *    Mercator space, so every phone agrees on the same cells).
 *  - Every cell your GPS route passes through becomes yours.
 *  - Run a CLOSED LOOP (come back within ~50 m of an earlier point of the
 *    route) and every cell inside the loop becomes yours too.
 *  - Cells you haven't revisited fade: fresh (7 days), fading (21), then stale.
 *
 * The same rules can later run on a server to let players take cells from
 * each other: nothing here depends on the phone.
 */

/* -------------------------------------------------------------------------- */
/*  Tunables                                                                  */
/* -------------------------------------------------------------------------- */

export const EARTH_RADIUS = 6378137;
export const WORLD_M = 2 * Math.PI * EARTH_RADIUS;

/** Hex circumradius in Web Mercator metres (about 50 m on the ground in India, 38 m in London). */
export const HEX_SIZE = 60;

/** GPS fixes worse than this are ignored. */
export const MAX_ACCURACY_M = 50;
/** Faster than this between two fixes is a GPS glitch (72 km/h). */
export const MAX_SPEED_MS = 20;
/** A gap longer than this is not joined up, so a lost signal can't "claim" a straight line. */
export const MAX_SEGMENT_M = 400;

export const LOOP_CLOSE_M = 50;
export const LOOP_MIN_LENGTH_M = 200;
export const LOOP_MIN_AREA_M2 = 5000;
/** area / perimeter in metres: rejects thin slivers (out-and-back on the same road). */
export const LOOP_MIN_RATIO = 6;
const LOOP_SAMPLE_M = 15;
const MAX_LOOP_SCAN = 300000;

export const FRESH_DAYS = 7;
export const FADING_DAYS = 21;

export const MIN_ZOOM = 11;
export const MAX_ZOOM = 19;

const DAY_MS = 86400000;

/* -------------------------------------------------------------------------- */
/*  Types                                                                     */
/* -------------------------------------------------------------------------- */

export type GeoPoint = {
  latitude: number;
  longitude: number;
  /** Milliseconds. */
  timestamp: number;
  accuracy?: number | null;
};

export type XY = { x: number; y: number };
export type Cell = { q: number; r: number };
export type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

export type RouteInput = {
  id: string;
  type: string;
  startedAt: number;
  distanceM: number;
  points: GeoPoint[];
};

export type Freshness = 'fresh' | 'fading' | 'stale';

export type CellInfo = {
  q: number;
  r: number;
  /** Mercator centre, cached for drawing. */
  x: number;
  y: number;
  firstAt: number;
  lastAt: number;
  visits: number;
  /** True if a route actually passed through it (not just a loop interior). */
  onPath: boolean;
};

export type Loop = {
  polygon: XY[];
  areaM2: number;
};

export type RunResult = {
  id: string;
  type: string;
  startedAt: number;
  distanceM: number;
  /** Every cell this run claimed (path and loop interiors), as "q,r". */
  cells: string[];
  newCells: number;
  loops: number;
  loopCells: number;
  bounds: Bounds | null;
  /** Down-sampled path for drawing. */
  path: XY[];
  /** Closed loops of this run (filled areas). */
  loopPolys: XY[][];
  /** Moving time, from the GPS timestamps. */
  durationSec: number;
};

export type TerritoryStats = {
  cells: number;
  areaKm2: number;
  loops: number;
  runs: number;
  newThisWeek: number;
  fresh: number;
  fading: number;
  stale: number;
};

export type Territory = {
  cells: Map<string, CellInfo>;
  runs: RunResult[];
  stats: TerritoryStats;
  bounds: Bounds | null;
};

/* -------------------------------------------------------------------------- */
/*  Projection                                                                */
/* -------------------------------------------------------------------------- */

const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function project(latitude: number, longitude: number): XY {
  const lat = Math.max(-85.05112878, Math.min(85.05112878, latitude));
  return {
    x: EARTH_RADIUS * rad(longitude),
    y: EARTH_RADIUS * Math.log(Math.tan(Math.PI / 4 + rad(lat) / 2)),
  };
}

export function unproject(x: number, y: number): { latitude: number; longitude: number } {
  return {
    longitude: deg(x / EARTH_RADIUS),
    latitude: deg(2 * Math.atan(Math.exp(y / EARTH_RADIUS)) - Math.PI / 2),
  };
}

/** Real metres per Mercator metre at a latitude. */
export const scaleAt = (latitude: number) => Math.cos(rad(latitude));

/** Straight-line distance in real metres (haversine). */
export function haversine(a: GeoPoint, b: GeoPoint): number {
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/* -------------------------------------------------------------------------- */
/*  Hex grid (pointy-top, axial coordinates)                                  */
/* -------------------------------------------------------------------------- */

const SQRT3 = Math.sqrt(3);

export const cellKey = (q: number, r: number) => `${q},${r}`;

export function parseCellKey(key: string): Cell {
  const [q, r] = key.split(',').map(Number);
  return { q, r };
}

export function cellCenter(c: Cell): XY {
  return { x: HEX_SIZE * SQRT3 * (c.q + c.r / 2), y: HEX_SIZE * 1.5 * c.r };
}

export function cellAt(x: number, y: number): Cell {
  const qf = ((SQRT3 / 3) * x - y / 3) / HEX_SIZE;
  const rf = ((2 / 3) * y) / HEX_SIZE;
  const sf = -qf - rf;

  let q = Math.round(qf);
  let r = Math.round(rf);
  const s = Math.round(sf);

  const dq = Math.abs(q - qf);
  const dr = Math.abs(r - rf);
  const ds = Math.abs(s - sf);

  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;

  // Avoid -0 so keys are stable.
  return { q: q + 0, r: r + 0 };
}

/** Unit corner offsets (pointy-top): multiply by the size. y points north. */
export const HEX_CORNERS: XY[] = [0, 1, 2, 3, 4, 5].map((i) => {
  const angle = rad(60 * i - 30);
  return { x: Math.cos(angle), y: Math.sin(angle) };
});

export function cellCorners(c: Cell): XY[] {
  const m = cellCenter(c);
  return HEX_CORNERS.map((o) => ({ x: m.x + o.x * HEX_SIZE, y: m.y + o.y * HEX_SIZE }));
}

/** Area of one cell in Mercator square metres. */
export const HEX_AREA_MERC = 1.5 * SQRT3 * HEX_SIZE * HEX_SIZE;

/** Real-world area of a cell centred at Mercator y. */
export function cellAreaM2(y: number): number {
  const lat = unproject(0, y).latitude;
  const k = scaleAt(lat);
  return HEX_AREA_MERC * k * k;
}

/* -------------------------------------------------------------------------- */
/*  Geometry                                                                  */
/* -------------------------------------------------------------------------- */

export function polygonArea(poly: XY[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

/** Even-odd rule, so figure-eights and self-crossing loops behave sensibly. */
export function pointInPolygon(x: number, y: number, poly: XY[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

export function boundsOf(points: XY[]): Bounds | null {
  if (points.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  points.forEach((p) => {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  });

  return { minX, minY, maxX, maxY };
}

export function mergeBounds(a: Bounds | null, b: Bounds | null): Bounds | null {
  if (!a) return b;
  if (!b) return a;
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

/** All cells whose centre lies inside the polygon. */
export function cellsInPolygon(poly: XY[]): Cell[] {
  const box = boundsOf(poly);
  if (!box || poly.length < 3) return [];

  const corners = [
    { x: box.minX, y: box.minY },
    { x: box.maxX, y: box.minY },
    { x: box.minX, y: box.maxY },
    { x: box.maxX, y: box.maxY },
  ];
  const qs = corners.map((c) => ((SQRT3 / 3) * c.x - c.y / 3) / HEX_SIZE);
  const rs = corners.map((c) => ((2 / 3) * c.y) / HEX_SIZE);

  const q0 = Math.floor(Math.min(...qs)) - 1;
  const q1 = Math.ceil(Math.max(...qs)) + 1;
  const r0 = Math.floor(Math.min(...rs)) - 1;
  const r1 = Math.ceil(Math.max(...rs)) + 1;

  if ((q1 - q0 + 1) * (r1 - r0 + 1) > MAX_LOOP_SCAN) return [];

  const out: Cell[] = [];
  for (let r = r0; r <= r1; r++) {
    for (let q = q0; q <= q1; q++) {
      const c = cellCenter({ q, r });
      if (c.x < box.minX || c.x > box.maxX || c.y < box.minY || c.y > box.maxY) continue;
      if (pointInPolygon(c.x, c.y, poly)) out.push({ q, r });
    }
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/*  Routes                                                                    */
/* -------------------------------------------------------------------------- */

const validPoint = (p: unknown): p is GeoPoint => {
  if (!p || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  return (
    typeof o.latitude === 'number' &&
    typeof o.longitude === 'number' &&
    Number.isFinite(o.latitude) &&
    Number.isFinite(o.longitude) &&
    Math.abs(o.latitude) <= 90 &&
    Math.abs(o.longitude) <= 180
  );
};

/** Drops poor-accuracy fixes and impossible jumps; keeps the order of time. */
export function cleanRoute(points: GeoPoint[]): GeoPoint[] {
  const sorted = points
    .filter(validPoint)
    .map((p) => ({
      latitude: p.latitude,
      longitude: p.longitude,
      timestamp: Number.isFinite(p.timestamp) ? p.timestamp : 0,
      accuracy: p.accuracy ?? null,
    }))
    .sort((a, b) => a.timestamp - b.timestamp);

  const out: GeoPoint[] = [];

  sorted.forEach((p) => {
    if (p.accuracy !== null && p.accuracy > MAX_ACCURACY_M) return;

    const last = out[out.length - 1];
    if (last) {
      const dt = (p.timestamp - last.timestamp) / 1000;
      const d = haversine(last, p);
      // Only judge speed when time actually passed (some data has no timestamps).
      if (dt > 0 && d > 30 && d / dt > MAX_SPEED_MS) return;
    }

    out.push(p);
  });

  return out;
}

/**
 * Samples along the path every ~1/3 cell so no cell is skipped, but does not
 * bridge long gaps (lost GPS signal).
 */
export function densify(path: XY[], latitude: number): XY[] {
  if (path.length === 0) return [];

  const k = scaleAt(latitude);
  const step = HEX_SIZE / 3;
  const out: XY[] = [path[0]];

  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const dist = Math.hypot(b.x - a.x, b.y - a.y);

    if (dist * k <= MAX_SEGMENT_M && dist > step) {
      const n = Math.ceil(dist / step);
      for (let s = 1; s < n; s++) {
        out.push({ x: a.x + ((b.x - a.x) * s) / n, y: a.y + ((b.y - a.y) * s) / n });
      }
    }
    out.push(b);
  }

  return out;
}

/** Closed loops in a route: where it comes back to within ~50 m of an earlier point. */
export function findLoops(path: XY[], latitude: number): Loop[] {
  if (path.length < 4) return [];

  const k = scaleAt(latitude);
  const spacing = LOOP_SAMPLE_M / k;

  const pts: XY[] = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const last = pts[pts.length - 1];
    if (Math.hypot(path[i].x - last.x, path[i].y - last.y) >= spacing) pts.push(path[i]);
  }
  const end = path[path.length - 1];
  const tail = pts[pts.length - 1];
  if (tail !== end && Math.hypot(end.x - tail.x, end.y - tail.y) > 0) pts.push(end);
  if (pts.length < 4) return [];

  // Cumulative length in real metres.
  const len: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) * k);
  }

  const closeMerc = LOOP_CLOSE_M / k;
  const loops: Loop[] = [];
  let from = 0;

  for (let j = 2; j < pts.length; j++) {
    for (let i = from; i < j; i++) {
      const around = len[j] - len[i];
      // Lengths only shrink as i grows, so stop once the loop would be too short.
      if (around < LOOP_MIN_LENGTH_M) break;

      if (Math.hypot(pts[j].x - pts[i].x, pts[j].y - pts[i].y) > closeMerc) continue;

      const polygon = pts.slice(i, j + 1);
      const areaM2 = polygonArea(polygon) * k * k;

      if (areaM2 >= LOOP_MIN_AREA_M2 && areaM2 / around >= LOOP_MIN_RATIO) {
        loops.push({ polygon, areaM2 });
        from = j;
        break;
      }
    }
  }

  return loops;
}

/** Sessions with a real GPS trace (indoor sessions have none). */
export function normalizeRoutes(raw: unknown): RouteInput[] {
  if (!Array.isArray(raw)) return [];

  const routes: RouteInput[] = [];

  raw.forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const s = item as Record<string, unknown>;
    if (!Array.isArray(s.points)) return;

    const points = (s.points as unknown[]).filter(validPoint);
    if (points.length < 5) return;

    const startedAt = Number(s.startedAt);

    routes.push({
      id: typeof s.id === 'string' && s.id ? s.id : `run-${index}`,
      type: typeof s.type === 'string' ? s.type : 'Run',
      startedAt: Number.isFinite(startedAt) && startedAt > 0 ? startedAt : points[0].timestamp,
      distanceM: Number.isFinite(Number(s.distanceM)) ? Math.max(0, Number(s.distanceM)) : 0,
      points,
    });
  });

  return routes.sort((a, b) => a.startedAt - b.startedAt);
}

/* -------------------------------------------------------------------------- */
/*  Claiming                                                                  */
/* -------------------------------------------------------------------------- */

export function freshnessOf(lastAt: number, now: number): Freshness {
  const days = (now - lastAt) / DAY_MS;
  if (days <= FRESH_DAYS) return 'fresh';
  if (days <= FADING_DAYS) return 'fading';
  return 'stale';
}

/** Down-samples a path for drawing (about one point per 10 m, at most `max`). */
export function drawPath(path: XY[], latitude: number, max = 600): XY[] {
  const k = scaleAt(latitude);
  const spacing = 10 / k;
  const out: XY[] = [];

  path.forEach((p, i) => {
    const last = out[out.length - 1];
    if (!last || i === path.length - 1 || Math.hypot(p.x - last.x, p.y - last.y) >= spacing) {
      out.push(p);
    }
  });

  if (out.length <= max) return out;
  const stride = Math.ceil(out.length / max);
  return out.filter((_, i) => i % stride === 0 || i === out.length - 1);
}

/** Works out the territory you hold from every GPS run, oldest first. */
export function buildTerritory(routes: RouteInput[], now: number = Date.now()): Territory {
  const cells = new Map<string, CellInfo>();
  const runs: RunResult[] = [];
  let loopsTotal = 0;
  let bounds: Bounds | null = null;

  const ordered = [...routes].sort((a, b) => a.startedAt - b.startedAt);

  ordered.forEach((route) => {
    const clean = cleanRoute(route.points);
    if (clean.length < 2) return;

    const meanLat = clean.reduce((sum, p) => sum + p.latitude, 0) / clean.length;
    const projected = clean.map((p) => project(p.latitude, p.longitude));
    const dense = densify(projected, meanLat);

    const onPath = new Set<string>();
    dense.forEach((p) => {
      const c = cellAt(p.x, p.y);
      onPath.add(cellKey(c.q, c.r));
    });

    const loops = findLoops(projected, meanLat);
    const inLoop = new Set<string>();
    loops.forEach((loop) => {
      cellsInPolygon(loop.polygon).forEach((c) => inLoop.add(cellKey(c.q, c.r)));
    });

    const claimed = new Set<string>([...onPath, ...inLoop]);
    let newCells = 0;
    let loopCells = 0;

    claimed.forEach((key) => {
      const existing = cells.get(key);
      const touchedPath = onPath.has(key);

      if (existing) {
        existing.lastAt = Math.max(existing.lastAt, route.startedAt);
        existing.visits += 1;
        existing.onPath = existing.onPath || touchedPath;
      } else {
        const c = parseCellKey(key);
        const m = cellCenter(c);
        cells.set(key, {
          q: c.q,
          r: c.r,
          x: m.x,
          y: m.y,
          firstAt: route.startedAt,
          lastAt: route.startedAt,
          visits: 1,
          onPath: touchedPath,
        });
        newCells += 1;
        if (!touchedPath) loopCells += 1;
      }
    });

    loopsTotal += loops.length;

    const path = drawPath(projected, meanLat);
    const runBounds = boundsOf(projected);
    bounds = mergeBounds(bounds, runBounds);

    runs.push({
      id: route.id,
      type: route.type,
      startedAt: route.startedAt,
      distanceM: route.distanceM,
      cells: Array.from(claimed),
      newCells,
      loops: loops.length,
      loopCells,
      bounds: runBounds,
      path,
      loopPolys: loops.map((l) => l.polygon),
      durationSec: clean.length > 1 ? Math.max(0, Math.round((clean[clean.length - 1].timestamp - clean[0].timestamp) / 1000)) : 0,
    });
  });

  // Totals.
  let areaM2 = 0;
  let fresh = 0;
  let fading = 0;
  let stale = 0;

  cells.forEach((info) => {
    areaM2 += cellAreaM2(info.y);
    const f = freshnessOf(info.lastAt, now);
    if (f === 'fresh') fresh += 1;
    else if (f === 'fading') fading += 1;
    else stale += 1;
  });

  const weekAgo = now - 7 * DAY_MS;
  const newThisWeek = runs
    .filter((r) => r.startedAt >= weekAgo)
    .reduce((sum, r) => sum + r.newCells, 0);

  return {
    cells,
    runs,
    bounds,
    stats: {
      cells: cells.size,
      areaKm2: areaM2 / 1e6,
      loops: loopsTotal,
      runs: runs.length,
      newThisWeek,
      fresh,
      fading,
      stale,
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  Map view maths                                                            */
/* -------------------------------------------------------------------------- */

export type View = { cx: number; cy: number; zoom: number };

/** Screen pixels per Mercator metre (matches the standard web-map zoom scale). */
export const pxPerMetre = (zoom: number) => (256 * 2 ** zoom) / WORLD_M;

export const clampZoom = (zoom: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));

export function toScreen(v: View, w: number, h: number, x: number, y: number): [number, number] {
  const s = pxPerMetre(v.zoom);
  return [w / 2 + (x - v.cx) * s, h / 2 - (y - v.cy) * s];
}

export function panBy(v: View, dx: number, dy: number): View {
  const s = pxPerMetre(v.zoom);
  return { cx: v.cx - dx / s, cy: v.cy + dy / s, zoom: v.zoom };
}

/** Zoom by `delta` levels, keeping the Mercator point under (ax, ay) fixed. */
export function zoomAround(
  v: View,
  delta: number,
  w: number,
  h: number,
  ax: number = w / 2,
  ay: number = h / 2,
): View {
  const zoom = clampZoom(v.zoom + delta);
  const before = pxPerMetre(v.zoom);
  const after = pxPerMetre(zoom);

  const worldX = v.cx + (ax - w / 2) / before;
  const worldY = v.cy - (ay - h / 2) / before;

  return { cx: worldX - (ax - w / 2) / after, cy: worldY + (ay - h / 2) / after, zoom };
}

/** A view that shows `bounds` with some padding. */
export function fitView(bounds: Bounds, w: number, h: number, padding = 36): View {
  const spanX = Math.max(bounds.maxX - bounds.minX, HEX_SIZE * 3);
  const spanY = Math.max(bounds.maxY - bounds.minY, HEX_SIZE * 3);
  const availW = Math.max(40, w - padding * 2);
  const availH = Math.max(40, h - padding * 2);

  const s = Math.min(availW / spanX, availH / spanY);
  const zoom = clampZoom(Math.log2((s * WORLD_M) / 256));

  return {
    cx: (bounds.minX + bounds.maxX) / 2,
    cy: (bounds.minY + bounds.maxY) / 2,
    zoom,
  };
}

/** A friendly scale bar: a round number of metres and how wide it is on screen. */
export function scaleBar(
  v: View,
  latitude: number,
  maxPx = 110,
): { metres: number; px: number; label: string } {
  const k = scaleAt(latitude);
  const s = pxPerMetre(v.zoom);
  const options = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];

  let best = options[0];
  options.forEach((m) => {
    if ((m / k) * s <= maxPx) best = m;
  });

  return {
    metres: best,
    px: (best / k) * s,
    label: best >= 1000 ? `${best / 1000} km` : `${best} m`,
  };
}

/* -------------------------------------------------------------------------- */
/*  Map tiles (optional street map under the territory)                       */
/* -------------------------------------------------------------------------- */

export type Tile = {
  z: number;
  x: number;
  y: number;
  left: number;
  top: number;
  size: number;
};

/** The standard 256px web-map tiles that cover the view. */
export function visibleTiles(v: View, w: number, h: number, maxTiles = 36): Tile[] {
  const tz = Math.max(0, Math.min(19, Math.round(v.zoom)));
  const n = 2 ** tz;
  const size = 256 * 2 ** (v.zoom - tz);

  const worldPx = 256 * 2 ** v.zoom;
  const cxPx = (v.cx / WORLD_M + 0.5) * worldPx;
  const cyPx = (0.5 - v.cy / WORLD_M) * worldPx;

  const x0 = Math.floor((cxPx - w / 2) / size);
  const x1 = Math.floor((cxPx + w / 2) / size);
  const y0 = Math.floor((cyPx - h / 2) / size);
  const y1 = Math.floor((cyPx + h / 2) / size);

  const tiles: Tile[] = [];
  for (let ty = y0; ty <= y1; ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = x0; tx <= x1; tx++) {
      tiles.push({
        z: tz,
        x: ((tx % n) + n) % n,
        y: ty,
        left: w / 2 + tx * size - cxPx,
        top: h / 2 + ty * size - cyPx,
        size,
      });
      if (tiles.length >= maxTiles) return tiles;
    }
  }
  return tiles;
}

/** Fills {z}, {x}, {y} (and {r}, which is always empty) into a tile URL template. */
export function tileUrl(template: string, t: { z: number; x: number; y: number }): string {
  return template
    .replace('{z}', String(t.z))
    .replace('{x}', String(t.x))
    .replace('{y}', String(t.y))
    .replace('{r}', '');
}

/* -------------------------------------------------------------------------- */
/*  Drawing helpers                                                           */
/* -------------------------------------------------------------------------- */

export type CellPaths = {
  freshPath: string;
  freshLoop: string;
  fadingPath: string;
  fadingLoop: string;
  stalePath: string;
  staleLoop: string;
  /** Cells on screen, for tests and debugging. */
  drawn: number;
};

const fmt = (n: number) => n.toFixed(1);

/**
 * A round blob for one cell. Every blob in a path is drawn the same way round,
 * so neighbouring blobs fill as ONE merged shape (no seams, no double shading).
 */
function hexPath(sx: number, sy: number, radiusPx: number): string {
  const r = radiusPx * 1.06;
  return `M${fmt(sx - r)} ${fmt(sy)}a${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(2 * r)} 0a${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(-2 * r)} 0Z`;
}

/** SVG path data for the cells on screen, grouped by freshness and by path/loop. */
export function cellPaths(
  territory: Territory,
  v: View,
  w: number,
  h: number,
  now: number,
  /** Cells to skip (e.g. ones another player has since taken from you). */
  exclude?: Set<string>,
): CellPaths {
  const out: CellPaths = {
    freshPath: '',
    freshLoop: '',
    fadingPath: '',
    fadingLoop: '',
    stalePath: '',
    staleLoop: '',
    drawn: 0,
  };

  const s = pxPerMetre(v.zoom);
  const radiusPx = HEX_SIZE * s;
  const margin = radiusPx * 1.2;

  territory.cells.forEach((cell, key) => {
    if (exclude && exclude.has(key)) return;
    const [sx, sy] = toScreen(v, w, h, cell.x, cell.y);
    if (sx < -margin || sx > w + margin || sy < -margin || sy > h + margin) return;

    const f = freshnessOf(cell.lastAt, now);
    const d = hexPath(sx, sy, radiusPx);
    out.drawn += 1;

    if (f === 'fresh') {
      if (cell.onPath) out.freshPath += d;
      else out.freshLoop += d;
    } else if (f === 'fading') {
      if (cell.onPath) out.fadingPath += d;
      else out.fadingLoop += d;
    } else if (cell.onPath) out.stalePath += d;
    else out.staleLoop += d;
  });

  return out;
}

/** Outline path for a set of cell keys (e.g. one run). */
export function outlinePath(keys: string[], v: View, w: number, h: number): string {
  const radiusPx = HEX_SIZE * pxPerMetre(v.zoom);
  let d = '';

  keys.forEach((key) => {
    const c = cellCenter(parseCellKey(key));
    const [sx, sy] = toScreen(v, w, h, c.x, c.y);
    if (sx < -radiusPx || sx > w + radiusPx || sy < -radiusPx || sy > h + radiusPx) return;
    d += hexPath(sx, sy, radiusPx);
  });

  return d;
}

/** One polyline path covering the given runs (runs fully off screen are skipped). */
export function routesPath(runs: RunResult[], v: View, w: number, h: number): string {
  let d = '';

  runs.forEach((run) => {
    if (run.path.length < 2) return;

    if (run.bounds) {
      const [x0, y1] = toScreen(v, w, h, run.bounds.minX, run.bounds.minY);
      const [x1, y0] = toScreen(v, w, h, run.bounds.maxX, run.bounds.maxY);
      if (x1 < 0 || x0 > w || y1 < 0 || y0 > h) return;
    }

    run.path.forEach((p, i) => {
      const [sx, sy] = toScreen(v, w, h, p.x, p.y);
      d += `${i === 0 ? 'M' : 'L'}${fmt(sx)} ${fmt(sy)}`;
    });
  });

  return d;
}

/** Faint grid lines every "scale bar" distance, so the map shows scale even without street tiles. */
export function gridPath(v: View, w: number, h: number, latitude: number): string {
  const bar = scaleBar(v, latitude, 160);
  const step = bar.metres / scaleAt(latitude);
  const s = pxPerMetre(v.zoom);

  const left = v.cx - w / 2 / s;
  const right = v.cx + w / 2 / s;
  const bottom = v.cy - h / 2 / s;
  const top = v.cy + h / 2 / s;

  let d = '';
  let guard = 0;

  for (let x = Math.ceil(left / step) * step; x <= right && guard < 80; x += step, guard++) {
    const [sx] = toScreen(v, w, h, x, 0);
    d += `M${sx.toFixed(1)} 0L${sx.toFixed(1)} ${h}`;
  }
  for (let y = Math.ceil(bottom / step) * step; y <= top && guard < 160; y += step, guard++) {
    const [, sy] = toScreen(v, w, h, 0, y);
    d += `M0 ${sy.toFixed(1)}L${w} ${sy.toFixed(1)}`;
  }

  return d;
}

/** Hexagon outline for a cell at a screen position (used for other players' cells). */
export function hexAt(sx: number, sy: number, radiusPx: number): string {
  return hexPath(sx, sy, radiusPx);
}

/** The q/r range covering the view, for asking a server for cells in view. */
export function cellRangeInView(
  v: View,
  w: number,
  h: number,
): { q0: number; q1: number; r0: number; r1: number } {
  const s = pxPerMetre(v.zoom);
  const halfW = w / 2 / s;
  const halfH = h / 2 / s;
  const corners = [
    { x: v.cx - halfW, y: v.cy - halfH },
    { x: v.cx + halfW, y: v.cy - halfH },
    { x: v.cx - halfW, y: v.cy + halfH },
    { x: v.cx + halfW, y: v.cy + halfH },
  ];
  const qs = corners.map((c) => ((SQRT3 / 3) * c.x - c.y / 3) / HEX_SIZE);
  const rs = corners.map((c) => ((2 / 3) * c.y) / HEX_SIZE);
  return {
    q0: Math.floor(Math.min(...qs)) - 1,
    q1: Math.ceil(Math.max(...qs)) + 1,
    r0: Math.floor(Math.min(...rs)) - 1,
    r1: Math.ceil(Math.max(...rs)) + 1,
  };
}


/** Distance (Mercator metres) from a point to a polyline. */
export function distanceToPath(x: number, y: number, path: XY[]): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i += 1) {
    const a = path[i - 1];
    const b = path[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2));
    best = Math.min(best, Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy)));
  }
  return best;
}

/** The run (newest first) whose filled loop contains the point, or whose route passes close to it. */
export function runAt<T extends { path: XY[]; loopPolys: XY[][] }>(runs: T[], x: number, y: number, toleranceM: number): T | null {
  for (let i = runs.length - 1; i >= 0; i -= 1) {
    if (runs[i].loopPolys.some((poly) => pointInPolygon(x, y, poly))) return runs[i];
  }
  let best: T | null = null;
  let bestD = toleranceM;
  for (let i = 0; i < runs.length; i += 1) {
    const d = distanceToPath(x, y, runs[i].path);
    if (d <= bestD) {
      best = runs[i];
      bestD = d;
    }
  }
  return best;
}

/** SVG path data for the filled loops of runs on screen. */
export function loopFillPath(runs: { loopPolys: XY[][] }[], v: View, w: number, h: number): string {
  let d = '';
  runs.forEach((run) => {
    run.loopPolys.forEach((poly) => {
      poly.forEach((p, i) => {
        const [sx, sy] = toScreen(v, w, h, p.x, p.y);
        d += `${i === 0 ? 'M' : 'L'}${fmt(sx)} ${fmt(sy)}`;
      });
      d += 'Z';
    });
  });
  return d;
}

/** Route lines of runs on screen, grouped by how fresh the run is. */
export function routesByFreshness(runs: RunResult[], v: View, w: number, h: number, now: number): Record<Freshness, string> {
  const out: Record<Freshness, string> = { fresh: '', fading: '', stale: '' };
  runs.forEach((run) => {
    if (run.path.length < 2) return;
    if (run.bounds) {
      const [x0, y1] = toScreen(v, w, h, run.bounds.minX, run.bounds.minY);
      const [x1, y0] = toScreen(v, w, h, run.bounds.maxX, run.bounds.maxY);
      if (x1 < 0 || x0 > w || y1 < 0 || y0 > h) return;
    }
    const f = freshnessOf(run.startedAt, now);
    run.path.forEach((p, i) => {
      const [sx, sy] = toScreen(v, w, h, p.x, p.y);
      out[f] += `${i === 0 ? 'M' : 'L'}${fmt(sx)} ${fmt(sy)}`;
    });
  });
  return out;
}


/**
 * One smooth outline around a group of cells (holes included). Shared edges
 * cancel out, the remaining edge is chained into loops and rounded off, so a
 * patch of cells reads as a single territory shape instead of separate tiles.
 */
export function territoryOutline(cells: Cell[], v: View, w: number, h: number): string {
  const key = (p: XY) => `${Math.round(p.x * 10)},${Math.round(p.y * 10)}`;
  const edges = new Map<string, { a: XY; b: XY; ka: string; kb: string }>();

  cells.forEach((c) => {
    const corners = cellCorners(c);
    for (let i = 0; i < 6; i += 1) {
      const a = corners[i];
      const b = corners[(i + 1) % 6];
      const ka = key(a);
      const kb = key(b);
      const reverse = `${kb}>${ka}`;
      if (edges.has(reverse)) edges.delete(reverse);
      else edges.set(`${ka}>${kb}`, { a, b, ka, kb });
    }
  });

  const byStart = new Map<string, string[]>();
  edges.forEach((e, id) => {
    const list = byStart.get(e.ka);
    if (list) list.push(id);
    else byStart.set(e.ka, [id]);
  });

  const used = new Set<string>();
  let d = '';

  edges.forEach((first, firstId) => {
    if (used.has(firstId)) return;
    const loop: XY[] = [];
    let id: string | undefined = firstId;
    let edge = first;
    while (id && !used.has(id)) {
      used.add(id);
      loop.push(edge.a);
      const next: string | undefined = (byStart.get(edge.kb) ?? []).find((n) => !used.has(n));
      if (!next) break;
      id = next;
      edge = edges.get(next) as typeof first;
    }
    if (loop.length < 3) return;

    // Screen points, then two rounds of corner cutting for a soft outline.
    let pts = loop.map((p) => toScreen(v, w, h, p.x, p.y));
    for (let round = 0; round < 2; round += 1) {
      const next: [number, number][] = [];
      for (let i = 0; i < pts.length; i += 1) {
        const p = pts[i];
        const q = pts[(i + 1) % pts.length];
        next.push([0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]]);
        next.push([0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]]);
      }
      pts = next;
    }
    pts.forEach((p, i) => {
      d += `${i === 0 ? 'M' : 'L'}${fmt(p[0])} ${fmt(p[1])}`;
    });
    d += 'Z';
  });

  return d;
}
