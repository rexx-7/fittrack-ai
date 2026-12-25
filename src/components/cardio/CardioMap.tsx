import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, Text, TextInput, View } from 'react-native';
import { Pressable } from '../ui/Haptic';

import { glass } from '../../constants/glassTheme';
import { palette, themedStyles } from '../../constants/themes';
import { useMyLocation } from '../../hooks/use-my-location';
import { haptic } from '../../lib/haptics';
import { KEYS } from '../../lib/keys';
import { CAN_SNAP, MAP_ATTRIBUTION, MAP_TILE_URL } from '../../lib/mapConfig';
import {
  LeaderRow,
  ONLINE_CONFIGURED,
  OnlineCell,
  PLAYER_COLORS,
  Player,
  claimCells,
  fetchCells,
  fetchOwnerCells,
  fetchRoutes,
  routeDebug,
  syncLocalRoutes,
  OnlineRoute,
  fetchLeaderboard,
  getPlayer,
  savePlayer,
} from '../../lib/online';
import {
  LatLng,
  SavedRoute,
  deleteRoute,
  legBetween,
  loadRoutes,
  pathLength,
  saveRoute,
} from '../../lib/routes';
import { readJSON } from '../../lib/storage';
import {
  Bounds,
  View as MapView,
  XY,
  boundsOf,
  buildTerritory,
  cellAreaM2,
  cellAt,
  polygonArea,
  HEX_SIZE,
  cellCenter,
  cellKey,
  cellRangeInView,
  pxPerMetre,
  RunResult,
  runAt,
  drawPath,
  fitView,
  normalizeRoutes,
  project,
  unproject,
  zoomAround,
} from '../../lib/territory';
import type { CardioSession, CardioType } from '../../services/cardio';
import { TerritoryMap, MapDot, MapLine } from '../ui/TerritoryMap';
import { Sheet } from './Sheet';

export type MapContext = {
  openRoutes: () => void;
  followName: string | null;
  clearFollow: () => void;
};

type Props = {
  session: CardioSession | null;
  activity: CardioType;
  topInset: number;
  /** Space taken by the tab bar, so panels sit above it. */
  tabSpace: number;
  /** Height of the bottom panel, so the scale bar and credit stay visible above it. */
  panelHeight: number;
  /** Rendered at the bottom while nothing else is open. */
  children: (ctx: MapContext) => React.ReactNode;
};

type Inspect = {
  name: string;
  color: string;
  mine: boolean;
  /** Where on the map it was touched (Mercator). */
  x: number;
  y: number;
  claimedAt: number;
  areaKm2: number;
  /** Total distance you ran, only known for your own territory. */
  runKm: number | null;
  /** Set when you touched a route you ran: that run's own numbers. */
  run?: { type: string; km: number; startedAt: number; durationSec: number; areaKm2: number };
};

const fmtArea = (km2: number) => (km2 >= 10 ? km2.toFixed(1) : km2 >= 0.1 ? km2.toFixed(2) : km2.toFixed(3));
const fmtDur = (sec: number) => {
  const t = Math.round(sec);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const r = t % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${String(r).padStart(2, '0')}`;
};
const paceText = (distanceM: number, sec: number) =>
  distanceM > 50 && sec > 0 ? `${fmtDur(sec / (distanceM / 1000))} /km` : '--';
const ago = (t: number) => {
  const days = Math.floor((Date.now() - t) / 86400000);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
};

const km = (m: number) => `${(m / 1000).toFixed(2)} km`;
const typeEmoji = (t: string) => (t === 'Cycling' ? '🚴' : t === 'Hiking' ? '🥾' : t === 'Walking' ? '🚶' : '🏃');

export function CardioMap({ session, activity, topInset, tabSpace, panelHeight, children }: Props) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<MapView | null>(null);
  const [focus, setFocus] = useState<{ key: number; bounds: Bounds } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [routes, setRoutes] = useState<ReturnType<typeof normalizeRoutes>>([]);

  const [mode, setMode] = useState<'solo' | 'everyone'>(ONLINE_CONFIGURED ? 'everyone' : 'solo');
  const [player, setPlayer] = useState<Player | null>(null);
  const [others, setOthers] = useState<OnlineCell[]>([]);
  const [pollTick, setPollTick] = useState(0);
  const [netError, setNetError] = useState(false);
  const [leaders, setLeaders] = useState<LeaderRow[]>([]);
  const [onlineRoutes, setOnlineRoutes] = useState<OnlineRoute[]>([]);
  const [routeNote, setRouteNote] = useState('');
  const [inspect, setInspect] = useState<Inspect | null>(null);
  const inspectSeq = useRef(0);

  const [sheet, setSheet] = useState<null | 'routes' | 'join' | 'setup' | 'leaders'>(null);
  const [saved, setSaved] = useState<SavedRoute[]>([]);
  const [follow, setFollow] = useState<SavedRoute | null>(null);

  const [drawing, setDrawing] = useState(false);
  const [waypoints, setWaypoints] = useState<LatLng[]>([]);
  const [legs, setLegs] = useState<LatLng[][]>([]);
  const [snap, setSnap] = useState(CAN_SNAP);
  const [pending, setPending] = useState(0);
  const [naming, setNaming] = useState(false);
  const [routeName, setRouteName] = useState('');
  const waypointsRef = useRef<LatLng[]>([]);

  const [joinName, setJoinName] = useState('');
  const [joinColor, setJoinColor] = useState(PLAYER_COLORS[3]);
  const [joinBusy, setJoinBusy] = useState(false);
  const [joinError, setJoinError] = useState('');

  const here = useMyLocation(true);
  const gotFirstFix = useRef(false);

  /* ------------------------------ data loading ----------------------------- */

  const reload = useCallback(async () => {
    const raw = await readJSON<unknown>(KEYS.cardio, []);
    setRoutes(normalizeRoutes(raw));
    setNow(Date.now());
  }, []);

  // Reload when a session starts or ends, so a finished run shows up at once.
  const sessionId = session ? session.id : '';
  useEffect(() => {
    void reload();
  }, [reload, sessionId]);

  useEffect(() => {
    void getPlayer().then((p) => {
      setPlayer(p);
      // Everyone is the default view, so ask a new player to join once.
      if (!p && ONLINE_CONFIGURED) setSheet('join');
    });
    void loadRoutes().then(setSaved);
  }, []);

  const territory = useMemo(() => buildTerritory(routes, now), [routes, now]);
  const stats0 = territory.stats;

  /* ------------------------------ camera ------------------------------------ */

  const focusOn = useCallback((bounds: Bounds) => {
    setFocus((cur) => ({ key: (cur ? cur.key : 0) + 1, bounds }));
  }, []);

  const focusHere = useCallback(
    (p: { latitude: number; longitude: number }) => {
      const m = project(p.latitude, p.longitude);
      focusOn({ minX: m.x - 150, maxX: m.x + 150, minY: m.y - 150, maxY: m.y + 150 });
    },
    [focusOn],
  );

  useEffect(() => {
    if (here && !gotFirstFix.current) {
      gotFirstFix.current = true;
      focusHere(here);
    }
  }, [here, focusHere]);

  // No GPS fix yet: show your territory until there is one.
  useEffect(() => {
    if (!gotFirstFix.current && !focus && territory.bounds) focusOn(territory.bounds);
  }, [territory.bounds, focus, focusOn]);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    const h = Math.floor(e.nativeEvent.layout.height);
    if (w !== size.w || h !== size.h) setSize({ w, h });
  };

  const zoomBy = (d: number) => {
    if (view && size.w > 0) setView(zoomAround(view, d, size.w, size.h));
  };

  /* ------------------------------ other players ----------------------------- */

  useEffect(() => {
    if (mode !== 'everyone' || !ONLINE_CONFIGURED) return;
    const id = setInterval(() => setPollTick((n) => n + 1), 20000);
    return () => clearInterval(id);
  }, [mode]);

  // Share the real path of runs saved on this device, so everyone can see them.
  useEffect(() => {
    if (mode !== 'everyone' || !ONLINE_CONFIGURED || !player) return;
    void syncLocalRoutes(routes).then((n) => {
      setRouteNote(routeDebug.upload);
      if (n > 0) setPollTick((t) => t + 1);
    });
  }, [mode, player, routes]);

  useEffect(() => {
    if (mode !== 'everyone' || !ONLINE_CONFIGURED || !view || size.w <= 0) return;
    if (view.zoom < 14) {
      setOthers([]);
      setOnlineRoutes([]);
      return;
    }
    const range = cellRangeInView(view, size.w, size.h);
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const half = { w: size.w / 2 / pxPerMetre(view.zoom), h: size.h / 2 / pxPerMetre(view.zoom) };
        const nw = unproject(view.cx - half.w, view.cy - half.h);
        const se = unproject(view.cx + half.w, view.cy + half.h);
        const [cells, found] = await Promise.all([
          fetchCells(range),
          fetchRoutes({
            minLat: Math.min(nw.latitude, se.latitude),
            maxLat: Math.max(nw.latitude, se.latitude),
            minLng: Math.min(nw.longitude, se.longitude),
            maxLng: Math.max(nw.longitude, se.longitude),
          }),
        ]);
        if (!alive) return;
        setOnlineRoutes(found);
        if (routeDebug.fetch) setRouteNote(routeDebug.fetch);
        setOthers(cells);
        setNetError(false);
        setNow(Date.now());
      } catch {
        if (alive) setNetError(true);
      }
    }, 500);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [mode, view, size.w, size.h, pollTick]);

  const chooseMode = (next: 'solo' | 'everyone') => {
    if (next === 'solo') {
      setMode('solo');
      setOthers([]);
      setOnlineRoutes([]);
      return;
    }
    if (!ONLINE_CONFIGURED) {
      setSheet('setup');
      return;
    }
    setMode('everyone');
    if (!player) setSheet('join');
  };

  const join = async () => {
    setJoinBusy(true);
    setJoinError('');
    try {
      const p = await savePlayer(joinName, joinColor, player);
      setPlayer(p);
      // Put the ground you already hold on the shared map.
      await claimCells(p, territory.cells.values());
      setSheet(null);
      setPollTick((n) => n + 1);
    } catch (e) {
      setJoinError(e instanceof Error ? e.message : 'Could not reach the server.');
    } finally {
      setJoinBusy(false);
    }
  };

  const openLeaders = async () => {
    setSheet('leaders');
    setLeaders(await fetchLeaderboard());
  };

  /* ------------------------------ route drawing ----------------------------- */

  const startDrawing = () => {
    setInspect(null);
    setSheet(null);
    setFollow(null);
    waypointsRef.current = [];
    setWaypoints([]);
    setLegs([]);
    setNaming(false);
    setRouteName('');
    setDrawing(true);
  };

  const stopDrawing = () => {
    waypointsRef.current = [];
    setWaypoints([]);
    setLegs([]);
    setNaming(false);
    setDrawing(false);
  };

  const addPoint = async (pt: LatLng) => {
    haptic.light();
    const list = waypointsRef.current;
    const prev = list[list.length - 1];
    const index = list.length;
    waypointsRef.current = [...list, pt];
    setWaypoints(waypointsRef.current);
    if (!prev) return;

    setPending((n) => n + 1);
    const leg = await legBetween(prev, pt, activity, snap);
    setPending((n) => n - 1);

    // Skip if that point was undone while the path was loading.
    if (waypointsRef.current[index] !== pt) return;
    setLegs((cur) => {
      const copy = [...cur];
      copy[index - 1] = leg;
      return copy;
    });
  };

  const othersByKey = useMemo(() => {
    const map = new Map<string, OnlineCell>();
    others.forEach((o) => map.set(o.key, o));
    return map;
  }, [others]);

  /** Touch the map: in draw mode place a point, otherwise show who owns the ground. */
  const onTap = (m: XY) => {
    if (drawing) {
      const { latitude, longitude } = unproject(m.x, m.y);
      void addPoint({ latitude, longitude });
      return;
    }

    const cell = cellAt(m.x, m.y);
    const key = cellKey(cell.q, cell.r);
    const centre = cellCenter(cell);
    const cellM2 = cellAreaM2(centre.y);
    const seq = ++inspectSeq.current;

    const theirs = mode === 'everyone' ? othersByKey.get(key) : undefined;
    const mineHere = territory.cells.get(key);

    // A route another player (or you, from another device) ran.
    const tol = Math.max(HEX_SIZE * 0.6, 26 / pxPerMetre(view ? view.zoom : 15));
    const online = mode === 'everyone' ? runAt<OnlineRoute>(onlineRoutes.filter((r) => !territory.runs.some((l) => l.id === r.id)), m.x, m.y, tol) : null;
    if (online) {
      const mineRoute = !!player && online.ownerId === player.id;
      const loopArea = online.loopPolys.reduce((sum, poly) => sum + polygonArea(poly), 0);
      const areaKm2 = loopArea / 1e6;
      setInspect({
        name: online.name,
        color: online.color,
        mine: mineRoute,
        x: m.x,
        y: m.y,
        claimedAt: online.startedAt,
        areaKm2: 0,
        runKm: null,
        run: { type: online.type, km: online.distanceM / 1000, startedAt: online.startedAt, durationSec: online.durationSec, areaKm2 },
      });
      void fetchOwnerCells(online.ownerId).then((count) => {
        if (count == null || inspectSeq.current !== seq) return;
        setInspect((cur) => (cur ? { ...cur, areaKm2: Math.max(cur.areaKm2, (count * cellM2) / 1e6), run: cur.run ? { ...cur.run } : cur.run } : cur));
      });
      haptic.light();
      return;
    }

    if (theirs && !(player && theirs.ownerId === player.id)) {
      // Someone else's ground: show what is known now, then fill in their total.
      const inView = others.filter((o) => o.ownerId === theirs.ownerId).length;
      setInspect({
        name: theirs.name,
        color: theirs.color,
        mine: false,
        x: centre.x,
        y: centre.y,
        claimedAt: theirs.claimedAt,
        areaKm2: (inView * cellM2) / 1e6,
        runKm: null,
      });
      void fetchOwnerCells(theirs.ownerId).then((count) => {
        if (count == null || inspectSeq.current !== seq) return;
        setInspect((cur) => (cur ? { ...cur, areaKm2: Math.max(cur.areaKm2, (count * cellM2) / 1e6) } : cur));
      });
      haptic.light();
      return;
    }

    // Your own territory: a filled loop or the glowing route of a run you did.
    const tolerance = Math.max(HEX_SIZE * 0.6, 26 / pxPerMetre(view ? view.zoom : 15));
    const hit = runAt<RunResult>(territory.runs, m.x, m.y, tolerance);
    if (hit && !(theirs && !(player && theirs.ownerId === player.id))) {
      const loopArea = hit.loopPolys.reduce((sum, poly) => sum + polygonArea(poly), 0);
      const areaKm2 = (loopArea > 0 ? loopArea : hit.cells.length * cellM2) / 1e6;
      setInspect({
        name: player ? player.name : 'You',
        color: player ? player.color : palette.accent,
        mine: true,
        x: m.x,
        y: m.y,
        claimedAt: hit.startedAt,
        areaKm2: stats0.areaKm2,
        runKm: routes.reduce((sum, r) => sum + r.distanceM, 0) / 1000,
        run: { type: hit.type, km: hit.distanceM / 1000, startedAt: hit.startedAt, durationSec: hit.durationSec, areaKm2 },
      });
      haptic.light();
      return;
    }

    if (mineHere || theirs) {
      const runKm = routes.reduce((sum, r) => sum + r.distanceM, 0) / 1000;
      setInspect({
        name: player ? player.name : 'You',
        color: player ? player.color : palette.accent,
        mine: true,
        x: centre.x,
        y: centre.y,
        claimedAt: mineHere ? mineHere.lastAt : theirs ? theirs.claimedAt : Date.now(),
        areaKm2: stats0.areaKm2,
        runKm,
      });
      if (player && mode === 'everyone') {
        void fetchOwnerCells(player.id).then((count) => {
          if (count == null || inspectSeq.current !== seq) return;
          setInspect((cur) => (cur ? { ...cur, areaKm2: Math.max(cur.areaKm2, (count * cellM2) / 1e6) } : cur));
        });
      }
      haptic.light();
      return;
    }

    setInspect(null);
  };

  const undo = () => {
    const next = waypointsRef.current.slice(0, -1);
    waypointsRef.current = next;
    setWaypoints(next);
    setLegs((cur) => cur.slice(0, Math.max(0, next.length - 1)));
  };

  const closeLoop = () => {
    const first = waypointsRef.current[0];
    if (first && waypointsRef.current.length >= 3) void addPoint({ ...first });
  };

  const draftPath: LatLng[] = useMemo(() => {
    const out: LatLng[] = [];
    for (let i = 1; i < waypoints.length; i++) {
      const leg = legs[i - 1] ?? [waypoints[i - 1], waypoints[i]];
      leg.forEach((p, j) => {
        if (i > 1 && j === 0) return;
        out.push(p);
      });
    }
    return out;
  }, [waypoints, legs]);

  const draftLength = pathLength(draftPath);

  const save = async () => {
    if (draftPath.length < 2) return;
    setSaved(await saveRoute(routeName, activity, draftPath));
    stopDrawing();
  };

  const chooseRoute = (r: SavedRoute) => {
    setFollow(r);
    setSheet(null);
    const pts = r.path.map((p) => project(p.latitude, p.longitude));
    const b = boundsOf(pts);
    if (b) focusOn(b);
  };

  const removeRoute = async (id: string) => {
    setSaved(await deleteRoute(id));
    if (follow && follow.id === id) setFollow(null);
  };

  /* ------------------------------ what is drawn ----------------------------- */

  const toXY = (path: LatLng[]): XY[] => path.map((p) => project(p.latitude, p.longitude));

  const trackLength = session ? session.points.length : 0;
  const trackXY = useMemo(() => {
    if (!session || session.points.length < 2) return [];
    const pts = session.points.map((p) => project(p.latitude, p.longitude));
    const meanLat = session.points.reduce((s, p) => s + p.latitude, 0) / session.points.length;
    return drawPath(pts, meanLat, 800);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, trackLength]);

  const followXY = useMemo(() => (follow ? toXY(follow.path) : []), [follow]);
  const draftXY = useMemo(() => toXY(draftPath), [draftPath]);

  const lines: MapLine[] = useMemo(() => {
    const out: MapLine[] = [];
    if (followXY.length > 1) {
      out.push({ id: 'follow-case', points: followXY, color: '#000000', width: 8, opacity: 0.4 });
      out.push({ id: 'follow', points: followXY, color: '#38BDF8', width: 4.5, dash: '10 7' });
    }
    if (draftXY.length > 1) {
      out.push({ id: 'draft-case', points: draftXY, color: '#000000', width: 9, opacity: 0.45 });
      out.push({ id: 'draft', points: draftXY, color: palette.accent, width: 5 });
    }
    if (trackXY.length > 1) {
      out.push({ id: 'track-case', points: trackXY, color: '#000000', width: 9, opacity: 0.45 });
      out.push({ id: 'track', points: trackXY, color: palette.accent, width: 5.5 });
    }
    return out;
  }, [followXY, draftXY, trackXY]);

  const dots: MapDot[] = useMemo(() => {
    const out: MapDot[] = [];
    if (followXY.length > 1) {
      out.push({ id: 'f-start', x: followXY[0].x, y: followXY[0].y, color: '#34D399', r: 6 });
      const end = followXY[followXY.length - 1];
      out.push({ id: 'f-end', x: end.x, y: end.y, color: '#F87171', r: 6 });
    }
    if (drawing) {
      waypoints.forEach((w, i) => {
        const m = project(w.latitude, w.longitude);
        const first = i === 0;
        out.push({
          id: `w${i}`,
          x: m.x,
          y: m.y,
          color: first ? '#34D399' : '#FFFFFF',
          ring: first ? '#FFFFFF' : palette.accent,
          r: first ? 7 : 5,
        });
      });
    }
    if (inspect) {
      out.push({ id: 'inspect', x: inspect.x, y: inspect.y, color: inspect.color, ring: '#FFFFFF', r: 8 });
    }
    if (here) {
      const m = project(here.latitude, here.longitude);
      out.push({ id: 'here', x: m.x, y: m.y, color: '#3B82F6', r: 7, halo: true });
    }
    return out;
  }, [followXY, drawing, waypoints, here, inspect]);

  const stats = territory.stats;
  const ctx: MapContext = {
    openRoutes: () => setSheet('routes'),
    followName: follow ? follow.name : null,
    clearFollow: () => setFollow(null),
  };

  const leaderCellM2 = cellAreaM2(view ? view.cy : here ? project(here.latitude, here.longitude).y : 0);
  const maxSheet = Math.max(240, size.h - tabSpace - topInset - 24);
  const zoomedOut = mode === 'everyone' && ONLINE_CONFIGURED && !!view && view.zoom < 14;

  return (
    <View style={styles.root} onLayout={onLayout}>
      <TerritoryMap
        territory={territory}
        view={view}
        onViewChange={setView}
        now={now}
        selectedRunId={null}
        focusRequest={focus}
        tileTemplate={MAP_TILE_URL}
        attribution={MAP_ATTRIBUTION}
        fill
        bare
        hideControls
        hideTerritory={drawing}
        fillRoute
        bottomInset={tabSpace + panelHeight + 6}
        onTap={onTap}
        myColor={player ? player.color : undefined}
        lines={lines}
        dots={dots}
        others={mode === 'everyone' ? others : undefined}
        onlineRoutes={mode === 'everyone' ? onlineRoutes : undefined}
        myId={player ? player.id : null}
      />

      {/* Top row: territory size and who you are playing against. */}
      <View style={[styles.top, { top: topInset }]} pointerEvents="box-none">
        <View style={styles.pill}>
          <View style={styles.gpsDot} />
          <Text style={styles.pillText}>{stats.areaKm2.toFixed(2)} km²</Text>
        </View>
        <View style={styles.segment}>
          {(['solo', 'everyone'] as const).map((m) => (
            <Pressable
              key={m}
              onPress={() => chooseMode(m)}
              accessibilityRole="button"
              accessibilityState={{ selected: mode === m }}
              style={[styles.segItem, mode === m && styles.segActive]}
            >
              <Text style={[styles.segText, mode === m && styles.segTextActive]}>
                {m === 'solo' ? 'Solo' : 'Everyone'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Right-hand controls, below the profile button. */}
      <View style={[styles.side, { top: topInset + 62 }]} pointerEvents="box-none">
        <RoundButton label="◎" a11y="Centre on me" onPress={() => here && focusHere(here)} />
        <RoundButton label="+" a11y="Zoom in" onPress={() => zoomBy(1)} />
        <RoundButton label="−" a11y="Zoom out" onPress={() => zoomBy(-1)} />
        <RoundButton
          label="⤢"
          a11y="Fit my territory"
          onPress={() => territory.bounds && focusOn(territory.bounds)}
        />
        <RoundButton label="✎" a11y="Draw a route" active={drawing} onPress={drawing ? stopDrawing : startDrawing} />
        {mode === 'everyone' && ONLINE_CONFIGURED ? (
          <RoundButton label="🏆" a11y="Leaderboard" onPress={openLeaders} />
        ) : null}
      </View>

      {routeNote && mode === 'everyone' && !inspect ? (
        <Pressable onPress={() => setRouteNote('')} style={[styles.inspect, { top: topInset + 56 }]} accessibilityRole="button">
          <View style={styles.inspectBody}>
            <Text style={styles.inspectName}>Routes</Text>
            <Text style={styles.inspectSub}>{routeNote}</Text>
          </View>
          <Text style={styles.inspectClose}>✕</Text>
        </Pressable>
      ) : null}

      {inspect && !drawing ? (
        <View style={[styles.inspect, { top: topInset + 56 }]} pointerEvents="box-none">
          <View style={[styles.inspectDot, { backgroundColor: inspect.color }]} />
          <View style={styles.inspectBody}>
            <Text style={styles.inspectName} numberOfLines={1}>
              {inspect.mine ? `${inspect.name} (you)` : inspect.name}
            </Text>
            {inspect.run ? (
              <>
                <View style={styles.inspectStats}>
                  <View>
                    <Text style={styles.inspectKm}>{inspect.run.km.toFixed(2)}</Text>
                    <Text style={styles.inspectSub}>km</Text>
                  </View>
                  <View>
                    <Text style={styles.inspectKm}>{inspect.run.durationSec > 0 ? fmtDur(inspect.run.durationSec) : '--'}</Text>
                    <Text style={styles.inspectSub}>duration</Text>
                  </View>
                  <View>
                    <Text style={styles.inspectKm}>{paceText(inspect.run.km * 1000, inspect.run.durationSec)}</Text>
                    <Text style={styles.inspectSub}>avg pace</Text>
                  </View>
                </View>
                <Text style={styles.inspectSub}>
                  {inspect.run.type} · {inspect.run.areaKm2 > 0 ? `${fmtArea(inspect.run.areaKm2)} km² · ` : ''}{ago(inspect.run.startedAt)}
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.inspectKm}>
                  {fmtArea(inspect.areaKm2)} km²
                  <Text style={styles.inspectSub}> territory</Text>
                </Text>
                <Text style={styles.inspectSub}>
                  {inspect.runKm != null && inspect.runKm > 0 ? `${inspect.runKm.toFixed(1)} km run · ` : ''}
                  last claimed {ago(inspect.claimedAt)}
                </Text>
              </>
            )}
          </View>
          <Pressable onPress={() => setInspect(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
            <Text style={styles.inspectClose}>✕</Text>
          </Pressable>
        </View>
      ) : null}

      {zoomedOut ? (
        <View style={[styles.notice, { top: topInset + 56 }]} pointerEvents="none">
          <Text style={styles.noticeText}>Zoom in to see other players</Text>
        </View>
      ) : null}
      {netError && mode === 'everyone' ? (
        <View style={[styles.notice, { top: topInset + 56 }]} pointerEvents="none">
          <Text style={styles.noticeText}>Can't reach the shared map right now</Text>
        </View>
      ) : null}
      {drawing && waypoints.length === 0 ? (
        <View style={[styles.notice, { top: topInset + 56 }]} pointerEvents="none">
          <Text style={styles.noticeText}>Tap the map to place your first point</Text>
        </View>
      ) : null}

      {/* Bottom: draw bar, a sheet, or the screen's own panel. */}
      {drawing ? (
        <View style={[styles.drawBar, { bottom: tabSpace }]}>
          <View style={styles.drawTop}>
            <View>
              <Text style={styles.drawKm}>{km(draftLength)}</Text>
              <Text style={styles.drawHint}>
                {waypoints.length} point{waypoints.length === 1 ? '' : 's'}
                {pending > 0 ? ' · finding path…' : snap && CAN_SNAP ? ' · snapped to paths' : ' · straight lines'}
              </Text>
            </View>
            {CAN_SNAP ? (
              <Pressable onPress={() => setSnap((s) => !s)} style={[styles.chip, snap && styles.chipOn]}>
                <Text style={[styles.chipText, snap && styles.chipTextOn]}>Snap to paths</Text>
              </Pressable>
            ) : null}
          </View>

          {naming ? (
            <View style={styles.nameRow}>
              <TextInput
                value={routeName}
                onChangeText={setRouteName}
                placeholder="Name this route"
                placeholderTextColor="#858B99"
                style={styles.input}
                autoFocus
                maxLength={40}
                onSubmitEditing={save}
              />
              <Pressable onPress={save} style={styles.primary}>
                <Text style={styles.primaryText}>Save</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.drawActions}>
              <Pressable onPress={undo} disabled={waypoints.length === 0} style={[styles.smallBtn, waypoints.length === 0 && styles.dim]}>
                <Text style={styles.smallText}>Undo</Text>
              </Pressable>
              <Pressable onPress={closeLoop} disabled={waypoints.length < 3} style={[styles.smallBtn, waypoints.length < 3 && styles.dim]}>
                <Text style={styles.smallText}>Close loop</Text>
              </Pressable>
              <Pressable onPress={stopDrawing} style={styles.smallBtn}>
                <Text style={styles.smallText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => setNaming(true)}
                disabled={draftPath.length < 2}
                style={[styles.primary, draftPath.length < 2 && styles.dim]}
              >
                <Text style={styles.primaryText}>Save</Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : sheet === 'routes' ? (
        <Sheet title="Routes" bottom={tabSpace} maxHeight={maxSheet} onClose={() => setSheet(null)}>
          <Pressable onPress={startDrawing} style={styles.primaryWide}>
            <Text style={styles.primaryText}>＋ Draw a new route</Text>
          </Pressable>
          {saved.length === 0 ? (
            <Text style={styles.muted}>
              No saved routes yet. Draw one by tapping points on the map, then pick it before you
              start and it shows as a dashed line to follow.
            </Text>
          ) : (
            saved.map((r) => (
              <View key={r.id} style={styles.routeRow}>
                <Pressable onPress={() => chooseRoute(r)} style={styles.routeMain} accessibilityRole="button">
                  <Text style={styles.routeName}>
                    {typeEmoji(r.type)} {r.name}
                  </Text>
                  <Text style={styles.routeMeta}>{km(r.distanceM)} · {r.type}</Text>
                </Pressable>
                <Pressable onPress={() => removeRoute(r.id)} hitSlop={8} accessibilityLabel={`Delete ${r.name}`}>
                  <Text style={styles.delete}>Delete</Text>
                </Pressable>
              </View>
            ))
          )}
        </Sheet>
      ) : sheet === 'join' ? (
        <Sheet title="Join the map" bottom={tabSpace} maxHeight={maxSheet} onClose={() => { setSheet(null); setMode('solo'); }}>
          <Text style={styles.muted}>
            Pick a name and colour. Other players see your territory in this colour, and you can take
            theirs by running through it.
          </Text>
          <TextInput
            value={joinName}
            onChangeText={setJoinName}
            placeholder="Your name"
            placeholderTextColor="#858B99"
            style={styles.input}
            maxLength={20}
          />
          <View style={styles.swatches}>
            {PLAYER_COLORS.map((c) => (
              <Pressable
                key={c}
                onPress={() => setJoinColor(c)}
                accessibilityRole="button"
                accessibilityLabel={`Colour ${c}`}
                style={[styles.swatch, { backgroundColor: c }, joinColor === c && styles.swatchOn]}
              />
            ))}
          </View>
          {joinError ? <Text style={styles.error}>{joinError}</Text> : null}
          <Pressable onPress={join} disabled={joinBusy} style={[styles.primaryWide, joinBusy && styles.dim]}>
            <Text style={styles.primaryText}>{joinBusy ? 'Joining…' : 'Join'}</Text>
          </Pressable>
        </Sheet>
      ) : sheet === 'setup' ? (
        <Sheet title="Online map isn't set up" bottom={tabSpace} maxHeight={maxSheet} onClose={() => setSheet(null)}>
          <Text style={styles.muted}>
            Seeing and taking other players' territory needs a small online database. Create a free
            Supabase project, run supabase/territory.sql in its SQL editor, then set
            EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY and rebuild. Solo mode keeps
            working in the meantime.
          </Text>
        </Sheet>
      ) : sheet === 'leaders' ? (
        <Sheet title="Top players" bottom={tabSpace} maxHeight={maxSheet} onClose={() => setSheet(null)}>
          {leaders.length === 0 ? (
            <Text style={styles.muted}>No one has run yet.</Text>
          ) : (
            [...leaders].sort((x, y) => y.distanceM - x.distanceM).map((l, i) => (
              <View key={l.ownerId} style={styles.routeRow}>
                <Text style={styles.rank}>{i + 1}</Text>
                <View style={[styles.swatchSmall, { backgroundColor: l.color }]} />
                <View style={styles.routeMain}>
                  <Text style={styles.routeName}>
                    {l.name}
                    {player && l.ownerId === player.id ? ' (you)' : ''}
                  </Text>
                  <Text style={styles.routeMeta}>
                    {l.distanceM > 0
                      ? `Time ${fmtDur(l.durationSec)} · Pace ${paceText(l.distanceM, l.durationSec)}`
                      : 'No runs yet'}
                  </Text>
                </View>
                <Text style={styles.routeName}>{(l.distanceM / 1000).toFixed(2)} km</Text>
              </View>
            ))
          )}
        </Sheet>
      ) : (
        <View style={[styles.panel, { bottom: tabSpace }]} pointerEvents="box-none">
          {children(ctx)}
        </View>
      )}
    </View>
  );
}

function RoundButton({ label, a11y, onPress, active }: { label: string; a11y: string; onPress: () => void; active?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={[styles.round, active && styles.roundActive]}
    >
      <Text style={[styles.roundText, active && { color: '#0B0D12' }]}>{label}</Text>
    </Pressable>
  );
}

const DARK = 'rgba(10,12,18,0.86)';

const styles = themedStyles(() => ({
  root: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  top: { position: 'absolute', left: 14, right: 78, flexDirection: 'row', alignItems: 'center', gap: 10 },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 14,
    borderRadius: 20, backgroundColor: DARK, borderWidth: 1, borderColor: glass.edge,
  },
  gpsDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: palette.accent },
  pillText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  segment: {
    flexDirection: 'row', height: 40, padding: 3, borderRadius: 20,
    backgroundColor: DARK, borderWidth: 1, borderColor: glass.edge,
  },
  segItem: { paddingHorizontal: 14, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  segActive: { backgroundColor: palette.alpha(0.22) },
  segText: { color: '#9CA3AF', fontSize: 13, fontWeight: '700' },
  segTextActive: { color: palette.accent },

  side: { position: 'absolute', right: 20, gap: 10, alignItems: 'center' },
  round: {
    width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center',
    backgroundColor: DARK, borderWidth: 1, borderColor: glass.edge,
  },
  roundActive: { backgroundColor: palette.accent },
  roundText: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },

  notice: {
    position: 'absolute', alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: 16, backgroundColor: DARK, borderWidth: 1, borderColor: glass.edge,
  },
  noticeText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' },

  panel: { position: 'absolute', left: 12, right: 12, zIndex: 10 },

  inspect: {
    position: 'absolute', left: 14, right: 78, zIndex: 20, flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 12, borderRadius: 18, backgroundColor: 'rgba(12,14,20,0.94)', borderWidth: 1, borderColor: glass.edge,
  },
  inspectStats: { flexDirection: 'row', gap: 22, marginTop: 4, marginBottom: 2 },
  inspectDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: '#FFFFFF' },
  inspectBody: { flex: 1 },
  inspectName: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  inspectKm: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', marginTop: 2 },
  inspectSub: { color: '#9CA3AF', fontSize: 11.5, fontWeight: '600' },
  inspectClose: { color: '#9CA3AF', fontSize: 16, fontWeight: '800', paddingHorizontal: 4 },

  drawBar: {
    position: 'absolute', left: 12, right: 12, zIndex: 30, padding: 16, borderRadius: 24,
    backgroundColor: 'rgba(12,14,20,0.94)', borderWidth: 1, borderColor: glass.edge, gap: 12,
  },
  drawTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  drawKm: { color: '#FFFFFF', fontSize: 30, fontWeight: '900' },
  drawHint: { color: '#858B99', fontSize: 11.5, marginTop: 2 },
  drawActions: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  nameRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  smallBtn: {
    flex: 1, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  smallText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  primary: {
    flex: 1, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    backgroundColor: palette.accent,
  },
  primaryWide: {
    height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center',
    backgroundColor: palette.accent,
  },
  primaryText: { color: '#0B0D12', fontSize: 14.5, fontWeight: '900' },
  dim: { opacity: 0.4 },
  chip: {
    paddingHorizontal: 12, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  chipOn: { backgroundColor: palette.alpha(0.22) },
  chipText: { color: '#C3C7D1', fontSize: 12, fontWeight: '700' },
  chipTextOn: { color: palette.accent },

  input: {
    flex: 1, height: 46, borderRadius: 14, paddingHorizontal: 14, color: '#FFFFFF', fontSize: 15,
    backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: glass.edge,
  },
  muted: { color: '#9CA3AF', fontSize: 13, lineHeight: 20 },
  error: { color: '#F87171', fontSize: 12.5 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  swatch: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: 'transparent' },
  swatchOn: { borderColor: '#FFFFFF' },
  swatchSmall: { width: 14, height: 14, borderRadius: 7 },

  routeRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10,
    borderTopWidth: 1, borderTopColor: glass.edge,
  },
  routeMain: { flex: 1 },
  routeName: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' },
  routeMeta: { color: '#858B99', fontSize: 11.5, marginTop: 2 },
  delete: { color: '#F87171', fontSize: 12, fontWeight: '800' },
  rank: { color: palette.accent, fontSize: 15, fontWeight: '900', width: 20 },
}));
