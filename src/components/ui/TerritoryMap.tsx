import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  GestureResponderEvent,
  Image,
  LayoutChangeEvent,
  PanResponder,
  Text,
  View,
} from 'react-native';
import { Pressable } from './Haptic';
import Svg, { Circle, G, Path } from 'react-native-svg';

import { glass } from '../../constants/glassTheme';
import { OnlineCell, OnlineRoute, freshnessOpacity } from '../../lib/online';
import { palette, themedStyles } from '../../constants/themes';
import {
  Bounds,
  HEX_SIZE,
  Territory,
  Cell,
  View as MapView,
  cellPaths,
  clampZoom,
  pxPerMetre,
  fitView,
  gridPath,
  outlinePath,
  panBy,
  routesPath,
  scaleBar,
  tileUrl,
  toScreen,
  unproject,
  visibleTiles,
  zoomAround,
  Freshness,
  freshnessOf,
  loopFillPath,
  parseCellKey,
  routesByFreshness,
  territoryOutline,
} from '../../lib/territory';

type Props = {
  territory: Territory;
  /** Null until the first fit. */
  view: MapView | null;
  onViewChange: (view: MapView) => void;
  /** Time used to work out how fresh each cell is. */
  now: number;
  selectedRunId: string | null;
  /** Change `key` to make the map fit `bounds`. */
  focusRequest: { key: number; bounds: Bounds } | null;
  height?: number;
  /** e.g. https://tiles.example.com/{z}/{x}/{y}.png. Leave empty for the plain board. */
  tileTemplate?: string;
  attribution?: string;
  /** True while a finger is on the map, so the page can stop scrolling. */
  onTouching?: (touching: boolean) => void;
  /** Fill the parent instead of using `height` (full-screen map). */
  fill?: boolean;
  /** Called for a quick tap, with the Mercator position that was tapped. */
  onTap?: (point: { x: number; y: number }) => void;
  /** Extra lines drawn on top (draft route, saved route, live track). Mercator points. */
  lines?: MapLine[];
  /** Extra dots drawn on top (waypoints, start/finish, your position). */
  dots?: MapDot[];
  /** Other players' (and your online) cells. */
  others?: OnlineCell[];
  /** Routes other players (and you, from another device) ran, drawn as glowing outlines. */
  onlineRoutes?: OnlineRoute[];
  /** Your online id: your own cells are skipped here because they're drawn from your runs. */
  myId?: string | null;
  /** Hide the + / − / fit buttons (the screen supplies its own). */
  hideControls?: boolean;
  /** Keep the scale bar and attribution above this much bottom UI. */
  bottomInset?: number;
  /** Square corners and no border, for full-screen use. */
  bare?: boolean;
  /** Hide your own territory (e.g. while drawing a route). */
  hideTerritory?: boolean;
  /** Fill the inside of each route (end joined to start), with no cell boundaries. */
  fillRoute?: boolean;
  /** Colour of your own territory (your player colour). Defaults to the theme accent. */
  myColor?: string;
};

export type MapLine = {
  id: string;
  points: { x: number; y: number }[];
  color: string;
  width?: number;
  dash?: string;
  opacity?: number;
};

export type MapDot = {
  id: string;
  x: number;
  y: number;
  color: string;
  r?: number;
  ring?: string;
  /** Soft halo behind the dot. */
  halo?: boolean;
  label?: string;
};

function pinchDistance(e: GestureResponderEvent): number | null {
  const touches = e.nativeEvent.touches;
  if (!touches || touches.length < 2) return null;
  return Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
}

/**
 * Your territory drawn as merged coloured areas. Drag to pan, pinch (or use the buttons) to
 * zoom. Cells are merged into a few SVG paths, so it stays smooth with
 * thousands of cells.
 */
export function TerritoryMap({
  territory,
  view,
  onViewChange,
  now,
  selectedRunId,
  focusRequest,
  height: fixedHeight = 420,
  tileTemplate,
  attribution,
  onTouching,
  fill = false,
  onTap,
  lines,
  dots,
  others,
  onlineRoutes,
  myId,
  hideControls = false,
  bottomInset = 10,
  bare = false,
  hideTerritory = false,
  fillRoute = false,
  myColor,
}: Props) {
  const [width, setWidth] = useState(0);
  const [measuredH, setMeasuredH] = useState(0);
  const [tileErrors, setTileErrors] = useState(0);
  const [tileOk, setTileOk] = useState(0);
  const height = fill ? measuredH : fixedHeight;
  const tapRef = useRef(onTap);
  tapRef.current = onTap;
  const sizeRef = useRef({ w: 0, h: 0 });
  sizeRef.current = { w: width, h: height };

  // Gesture handlers are created once, so they read the latest values from refs.
  const viewRef = useRef<MapView | null>(view);
  viewRef.current = view;
  const changeRef = useRef(onViewChange);
  changeRef.current = onViewChange;
  const touchingRef = useRef(onTouching);
  touchingRef.current = onTouching;

  const gesture = useRef<{
    view: MapView;
    pinch: number | null;
    pinchZoom: number;
    x: number;
    y: number;
    at: number;
    multi: boolean;
  } | null>(null);
  const frame = useRef<number | null>(null);
  const pending = useRef<MapView | null>(null);

  const commit = (next: MapView) => {
    pending.current = next;
    if (frame.current !== null) return;

    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      if (pending.current) changeRef.current(pending.current);
      pending.current = null;
    });
  };

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const base = viewRef.current;
        if (!base) return;
        gesture.current = {
          view: base,
          pinch: pinchDistance(e),
          pinchZoom: base.zoom,
          x: e.nativeEvent.locationX,
          y: e.nativeEvent.locationY,
          at: Date.now(),
          multi: false,
        };
        touchingRef.current?.(true);
      },
      onPanResponderMove: (e, g) => {
        const start = gesture.current;
        if (!start) return;

        let next = panBy(start.view, g.dx, g.dy);
        const d = pinchDistance(e);

        if (d !== null) {
          start.multi = true;
          if (start.pinch === null) {
            // A second finger landed mid-drag: zoom from where we are now.
            start.pinch = d;
            start.pinchZoom = viewRef.current ? viewRef.current.zoom : start.view.zoom;
          } else {
            next = { ...next, zoom: clampZoom(start.pinchZoom + Math.log2(d / start.pinch)) };
          }
        }

        commit(next);
      },
      onPanResponderRelease: (_e, g) => {
        const start = gesture.current;
        gesture.current = null;
        touchingRef.current?.(false);

        // A short, still, single-finger touch is a tap.
        const v = viewRef.current;
        const { w, h } = sizeRef.current;
        if (
          start &&
          v &&
          tapRef.current &&
          !start.multi &&
          Math.abs(g.dx) < 8 &&
          Math.abs(g.dy) < 8 &&
          Date.now() - start.at < 450 &&
          w > 0
        ) {
          const s = pxPerMetre(v.zoom);
          tapRef.current({
            x: v.cx + (start.x - w / 2) / s,
            y: v.cy - (start.y - h / 2) / s,
          });
        }
      },
      onPanResponderTerminate: () => {
        gesture.current = null;
        touchingRef.current?.(false);
      },
    }),
  ).current;

  const onLayout = (e: LayoutChangeEvent) => {
    const next = Math.floor(e.nativeEvent.layout.width);
    if (next > 0 && next !== width) setWidth(next);
    const nextH = Math.floor(e.nativeEvent.layout.height);
    if (fill && nextH > 0 && nextH !== measuredH) setMeasuredH(nextH);
  };

  // Fit when asked (first load, "fit all", picking a run).
  const focusKey = focusRequest ? focusRequest.key : -1;
  useEffect(() => {
    if (!focusRequest || width <= 0 || height <= 0) return;
    changeRef.current(fitView(focusRequest.bounds, width, height));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, width, height]);

  const latitude = view ? unproject(view.cx, view.cy).latitude : 0;

  const layers = useMemo(() => {
    if (!view || width <= 0 || height <= 0) return null;

    const selectedRun = selectedRunId
      ? territory.runs.find((r) => r.id === selectedRunId) ?? null
      : null;
    const newest = territory.runs.length > 0 ? territory.runs[territory.runs.length - 1] : null;
    const newestEnd = newest && newest.path.length > 0 ? newest.path[newest.path.length - 1] : null;

    // Cells another player holds now: don't draw them as yours any more.
    const lost = new Set<string>();
    const othersByStyle = new Map<string, Cell[]>();
    if (others && others.length > 0) {
      const radiusPx = HEX_SIZE * pxPerMetre(view.zoom);
      const margin = radiusPx * 1.2;
      others.forEach((cell) => {
        const mine = !!myId && cell.ownerId === myId;
        if (!mine) lost.add(cell.key);
        // Your own cells come from your runs; skip them unless they only exist online.
        if (mine && territory.cells.has(cell.key)) return;
        const [sx, sy] = toScreen(view, width, height, cell.x, cell.y);
        if (sx < -margin || sx > width + margin || sy < -margin || sy > height + margin) return;
        const style = `${cell.color}|${freshnessOpacity(cell.claimedAt, now)}`;
        const list = othersByStyle.get(style);
        if (list) list.push(parseCellKey(cell.key));
        else othersByStyle.set(style, [parseCellKey(cell.key)]);
      });
    }

    const linePaths = (lines ?? [])
      .filter((l) => l.points.length >= 2)
      .map((l) => ({
        ...l,
        d: l.points
          .map((p, i) => {
            const [sx, sy] = toScreen(view, width, height, p.x, p.y);
            return `${i === 0 ? 'M' : 'L'}${sx.toFixed(1)} ${sy.toFixed(1)}`;
          })
          .join(''),
      }));

    const dotPoints = (dots ?? []).map((d) => {
      const [sx, sy] = toScreen(view, width, height, d.x, d.y);
      return { ...d, sx, sy };
    });

    return {
      lost,
      othersByStyle: Array.from(othersByStyle.entries()).map(([style, list]) => [style, territoryOutline(list, view, width, height)] as [string, string]),
      linePaths,
      dotPoints,
      cells: cellPaths(territory, view, width, height, now, lost),
      routes: routesPath(territory.runs, view, width, height),
      online: (() => {
        const localIds = new Set(territory.runs.map((r) => r.id));
        const groups = new Map<string, { color: string; loops: string; lines: string }>();
        (onlineRoutes ?? []).forEach((r) => {
          if (localIds.has(r.id) || r.path.length < 2) return;
          const f = freshnessOf(r.startedAt, now);
          const color = f === 'stale' ? '#94A3B8' : r.color;
          const k = `${color}|${f}`;
          const g = groups.get(k) ?? { color, loops: '', lines: '' };
          g.loops += loopFillPath([fillRoute ? { loopPolys: [r.path] } : r], view, width, height);
          r.path.forEach((p, i) => {
            const [sx, sy] = toScreen(view, width, height, p.x, p.y);
            g.lines += `${i === 0 ? 'M' : 'L'}${sx.toFixed(1)} ${sy.toFixed(1)}`;
          });
          groups.set(k, g);
        });
        return Array.from(groups.entries()).map(([k, g]) => ({ k, f: k.split('|')[1] as Freshness, ...g }));
      })(),
      routeOwners: new Set((onlineRoutes ?? []).map((r) => r.ownerId)),
      loopFill: loopFillPath(
        fillRoute ? territory.runs.map((r) => ({ loopPolys: [r.path] })) : territory.runs,
        view,
        width,
        height,
      ),
      routeLines: routesByFreshness(territory.runs, view, width, height, now),
      grid: tileTemplate ? '' : gridPath(view, width, height, latitude),
      selected: selectedRun ? outlinePath(selectedRun.cells, view, width, height) : '',
      selectedStart:
        selectedRun && selectedRun.path.length > 0
          ? toScreen(view, width, height, selectedRun.path[0].x, selectedRun.path[0].y)
          : null,
      selectedEnd:
        selectedRun && selectedRun.path.length > 0
          ? toScreen(
              view,
              width,
              height,
              selectedRun.path[selectedRun.path.length - 1].x,
              selectedRun.path[selectedRun.path.length - 1].y,
            )
          : null,
      here: newestEnd ? toScreen(view, width, height, newestEnd.x, newestEnd.y) : null,
      tiles: tileTemplate ? visibleTiles(view, width, height) : [],
      bar: scaleBar(view, latitude),
    };
  }, [territory, view, width, height, now, selectedRunId, tileTemplate, latitude, others, myId, lines, dots, onlineRoutes, fillRoute]);

  const zoomBy = (delta: number) => {
    if (view && width > 0) onViewChange(zoomAround(view, delta, width, height));
  };

  const fitAll = () => {
    if (territory.bounds && width > 0) onViewChange(fitView(territory.bounds, width, height));
  };

  const goLatest = () => {
    const newest = territory.runs[territory.runs.length - 1];
    if (newest && newest.bounds && width > 0) onViewChange(fitView(newest.bounds, width, height));
  };

  const accent = palette.accent;
  const own = myColor ?? accent;

  return (
    <View
      style={[
        styles.frame,
        fill ? styles.fill : { height },
        bare && styles.bare,
      ]}
      onLayout={onLayout}
      accessibilityLabel="Territory map"
      {...responder.panHandlers}
    >
      {layers
        ? layers.tiles.map((t) => (
            <Image
              key={`${t.z}/${t.x}/${t.y}`}
              source={{ uri: tileUrl(tileTemplate ?? '', t) }}
              onError={() => setTileErrors((n) => n + 1)}
              onLoad={() => setTileOk((n) => n + 1)}
              style={{
                position: 'absolute',
                left: t.left,
                top: t.top,
                width: t.size + 0.5,
                height: t.size + 0.5,
              }}
            />
          ))
        : null}

      {layers ? (
        <Svg width={width} height={height} style={styles.svg}>
          {layers.grid ? (
            <Path d={layers.grid} stroke="rgba(255,255,255,0.07)" strokeWidth={1} fill="none" />
          ) : null}

          {(fillRoute ? [] : layers.othersByStyle).map(([style, d]) => {
            const [color, opacity] = style.split('|');
            const k = Number(opacity) / 0.5;
            const hasRoutes = layers.online.some((g) => g.color === color);
            if (hasRoutes) return null; // the real route is drawn instead
            return (
              <G key={style}>
                <Path d={d} fill={color} fillOpacity={Number(opacity) * 0.8} />
                <Path d={d} stroke={color} strokeOpacity={0.14 * k} strokeWidth={12} fill="none" strokeLinejoin="round" />
                <Path d={d} stroke={color} strokeOpacity={0.3 * k} strokeWidth={6} fill="none" strokeLinejoin="round" />
                <Path d={d} stroke={color} strokeOpacity={Math.min(1, 0.9 * k + 0.1)} strokeWidth={2.2} fill="none" strokeLinejoin="round" />
              </G>
            );
          })}

          {layers.online.map((g) => {
            const k = g.f === 'fresh' ? 1 : g.f === 'fading' ? 0.7 : 0.45;
            return (
              <G key={`online-${g.k}`}>
                {g.loops ? <Path d={g.loops} fill={g.color} fillOpacity={(fillRoute ? 0.42 : 0.26) * k} /> : null}
                <Path d={g.lines} stroke={g.color} strokeOpacity={0.14 * k} strokeWidth={14} fill="none" strokeLinejoin="round" strokeLinecap="round" />
                <Path d={g.lines} stroke={g.color} strokeOpacity={0.3 * k} strokeWidth={7} fill="none" strokeLinejoin="round" strokeLinecap="round" />
                <Path d={g.lines} stroke={g.color} strokeOpacity={k} strokeWidth={3} fill="none" strokeLinejoin="round" strokeLinecap="round" />
                <Path d={g.lines} stroke="#FFFFFF" strokeOpacity={0.75 * k} strokeWidth={1} fill="none" strokeLinejoin="round" strokeLinecap="round" />
              </G>
            );
          })}

          {/* Your territory: filled loops with a glowing outline along the route you took. */}
          {!hideTerritory && layers.loopFill ? (
            <Path d={layers.loopFill} fill={own} fillOpacity={fillRoute ? 0.42 : 0.26} />
          ) : null}
          {!hideTerritory
            ? (['stale', 'fading', 'fresh'] as const).map((f) => {
                const d = layers.routeLines[f];
                if (!d) return null;
                const color = f === 'stale' ? '#94A3B8' : own;
                const k = f === 'fresh' ? 1 : f === 'fading' ? 0.7 : 0.45;
                return (
                  <G key={`route-${f}`}>
                    <Path d={d} stroke={color} strokeOpacity={0.14 * k} strokeWidth={14} fill="none" strokeLinejoin="round" strokeLinecap="round" />
                    <Path d={d} stroke={color} strokeOpacity={0.3 * k} strokeWidth={7} fill="none" strokeLinejoin="round" strokeLinecap="round" />
                    <Path d={d} stroke={color} strokeOpacity={k} strokeWidth={3} fill="none" strokeLinejoin="round" strokeLinecap="round" />
                    <Path d={d} stroke="#FFFFFF" strokeOpacity={0.75 * k} strokeWidth={1} fill="none" strokeLinejoin="round" strokeLinecap="round" />
                  </G>
                );
              })
            : null}

          {layers.selected ? (
            <Path d={layers.selected} fill="#FFFFFF" fillOpacity={0.22} />
          ) : null}
          {layers.selectedStart ? (
            <Circle
              cx={layers.selectedStart[0]}
              cy={layers.selectedStart[1]}
              r={5}
              fill="#FFFFFF"
              stroke="#05060A"
              strokeWidth={2}
            />
          ) : null}
          {layers.selectedEnd ? (
            <Circle
              cx={layers.selectedEnd[0]}
              cy={layers.selectedEnd[1]}
              r={5}
              fill={accent}
              stroke="#05060A"
              strokeWidth={2}
            />
          ) : null}

          {layers.linePaths.map((l) => (
            <Path
              key={l.id}
              d={l.d}
              stroke={l.color}
              strokeOpacity={l.opacity ?? 1}
              strokeWidth={l.width ?? 4}
              strokeDasharray={l.dash}
              fill="none"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}

          {layers.dotPoints.map((d) => (
            <React.Fragment key={d.id}>
              {d.halo ? (
                <Circle cx={d.sx} cy={d.sy} r={(d.r ?? 6) * 2.6} fill={d.color} fillOpacity={0.25} />
              ) : null}
              <Circle
                cx={d.sx}
                cy={d.sy}
                r={d.r ?? 6}
                fill={d.color}
                stroke={d.ring ?? '#FFFFFF'}
                strokeWidth={2.5}
              />
            </React.Fragment>
          ))}

          {!hideTerritory && layers.here && !(dots && dots.length) ? (
            <>
              <Circle cx={layers.here[0]} cy={layers.here[1]} r={9} fill={accent} fillOpacity={0.25} />
              <Circle
                cx={layers.here[0]}
                cy={layers.here[1]}
                r={4.5}
                fill={accent}
                stroke="#FFFFFF"
                strokeWidth={2}
              />
            </>
          ) : null}
        </Svg>
      ) : (
        <View style={styles.loading}>
          <Text style={styles.loadingText}>Loading map…</Text>
        </View>
      )}

      {layers ? (
        <View style={[styles.scale, { bottom: bottomInset }]} pointerEvents="none">
          <View style={[styles.scaleLine, { width: layers.bar.px }]} />
          <Text style={styles.scaleText}>{layers.bar.label}</Text>
        </View>
      ) : null}

      {fill && (!tileTemplate || (tileErrors >= 3 && tileOk === 0)) ? (
        <View style={styles.mapHint} pointerEvents="none">
          <Text style={styles.mapHintText}>
            {!tileTemplate
              ? 'Map key missing in this build. Add it in src/lib/localConfig.ts and rebuild.'
              : 'Map pictures could not load. Check the Mapbox token and your connection.'}
          </Text>
        </View>
      ) : null}

      {tileTemplate && attribution ? (
        <Text style={[styles.attribution, { bottom: bottomInset - 4 }]} pointerEvents="none">
          {attribution}
        </Text>
      ) : null}

      {hideControls ? null : <View style={styles.controls}>
        <Pressable
          onPress={() => zoomBy(1)}
          style={styles.control}
          accessibilityRole="button"
          accessibilityLabel="Zoom in"
        >
          <Text style={styles.controlText}>+</Text>
        </Pressable>
        <Pressable
          onPress={() => zoomBy(-1)}
          style={styles.control}
          accessibilityRole="button"
          accessibilityLabel="Zoom out"
        >
          <Text style={styles.controlText}>−</Text>
        </Pressable>
        <Pressable
          onPress={fitAll}
          style={styles.control}
          accessibilityRole="button"
          accessibilityLabel="Fit all territory"
        >
          <Text style={styles.controlSmall}>⤢</Text>
        </Pressable>
        <Pressable
          onPress={goLatest}
          style={styles.control}
          accessibilityRole="button"
          accessibilityLabel="Go to latest run"
        >
          <Text style={styles.controlSmall}>◎</Text>
        </Pressable>
      </View>}
    </View>
  );
}

const styles = themedStyles(() => ({
  frame: {
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#0A0E14',
    borderWidth: 1,
    borderColor: glass.edge,
  },
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  mapHint: { position: 'absolute', left: 14, right: 80, top: 120, padding: 10, borderRadius: 14, backgroundColor: 'rgba(10,12,18,0.88)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.5)' },
  mapHintText: { color: '#FBBF24', fontSize: 12, fontWeight: '700' },
  bare: { borderRadius: 0, borderWidth: 0 },
  svg: { position: 'absolute', left: 0, top: 0 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { color: '#858B99', fontSize: 13 },

  scale: { position: 'absolute', left: 12, bottom: 10, alignItems: 'flex-start', gap: 3 },
  scaleLine: {
    height: 5,
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    borderColor: 'rgba(255,255,255,0.75)',
  },
  scaleText: { color: 'rgba(255,255,255,0.85)', fontSize: 10.5, fontWeight: '800' },
  attribution: {
    position: 'absolute',
    right: 8,
    bottom: 6,
    color: 'rgba(255,255,255,0.7)',
    fontSize: 9.5,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },

  controls: { position: 'absolute', right: 10, top: 10, gap: 8 },
  control: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(16,19,28,0.88)',
    borderWidth: 1,
    borderColor: glass.edge,
  },
  controlText: { color: '#FFFFFF', fontSize: 22, fontWeight: '700', marginTop: -2 },
  controlSmall: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
}));
