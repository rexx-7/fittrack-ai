import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  GestureResponderEvent,
  Image,
  LayoutChangeEvent,
  PanResponder,
  Pressable,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { glass } from '../../constants/glassTheme';
import { palette, themedStyles } from '../../constants/themes';
import {
  Bounds,
  GeoPoint,
  Territory,
  View as MapView,
  cellPaths,
  clampZoom,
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
  draftRoute?: GeoPoint[];
  onMapTap?: (point: GeoPoint) => void;
};

function pinchDistance(e: GestureResponderEvent): number | null {
  const touches = e.nativeEvent.touches;
  if (!touches || touches.length < 2) return null;
  return Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
}

/**
 * Your territory drawn as hexagons. Drag to pan, pinch (or use the buttons) to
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
  height = 420,
  tileTemplate,
  attribution,
  onTouching,
  draftRoute = [],
  onMapTap,
}: Props) {
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);
  const heightRef = useRef(height);
  widthRef.current = width;
  heightRef.current = height;

  // Gesture handlers are created once, so they read the latest values from refs.
  const viewRef = useRef<MapView | null>(view);
  viewRef.current = view;
  const changeRef = useRef(onViewChange);
  changeRef.current = onViewChange;
  const touchingRef = useRef(onTouching);
  touchingRef.current = onTouching;
  const tapRef = useRef(onMapTap);
  tapRef.current = onMapTap;

  const gesture = useRef<{ view: MapView; pinch: number | null; pinchZoom: number } | null>(null);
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
        gesture.current = { view: base, pinch: pinchDistance(e), pinchZoom: base.zoom };
        touchingRef.current?.(true);
      },
      onPanResponderMove: (e, g) => {
        const start = gesture.current;
        if (!start) return;

        let next = panBy(start.view, g.dx, g.dy);
        const d = pinchDistance(e);

        if (d !== null) {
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
      onPanResponderRelease: (e, g) => {
        const wasTap = Math.abs(g.dx) < 8 && Math.abs(g.dy) < 8;
        const current = viewRef.current;
        if (wasTap && current && widthRef.current > 0 && tapRef.current) {
          const x = e.nativeEvent.locationX - widthRef.current / 2;
          const y = heightRef.current / 2 - e.nativeEvent.locationY;
          const scale = (256 * 2 ** current.zoom) / 40075016.68557849;
          const geo = unproject(current.cx + x / scale, current.cy + y / scale);
          tapRef.current({ ...geo, timestamp: Date.now() });
        }
        gesture.current = null;
        touchingRef.current?.(false);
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
  };

  // Fit when asked (first load, "fit all", picking a run).
  const focusKey = focusRequest ? focusRequest.key : -1;
  useEffect(() => {
    if (!focusRequest || width <= 0) return;
    changeRef.current(fitView(focusRequest.bounds, width, height));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, width, height]);

  const latitude = view ? unproject(view.cx, view.cy).latitude : 0;

  const layers = useMemo(() => {
    if (!view || width <= 0) return null;

    const selectedRun = selectedRunId
      ? territory.runs.find((r) => r.id === selectedRunId) ?? null
      : null;
    const newest = territory.runs.length > 0 ? territory.runs[territory.runs.length - 1] : null;
    const newestEnd = newest && newest.path.length > 0 ? newest.path[newest.path.length - 1] : null;

    return {
      cells: cellPaths(territory, view, width, height, now),
      routes: routesPath(territory.runs, view, width, height),
      draft: draftRoute.map((p) => toScreen(view, width, height, (p.longitude * Math.PI / 180) * 6378137, 6378137 * Math.log(Math.tan(Math.PI / 4 + Math.max(-85.0511, Math.min(85.0511, p.latitude)) * Math.PI / 360)))).map((p) => `${p[0]},${p[1]}`).join(' '),
      draftPoints: draftRoute.map((p) => toScreen(view, width, height, (p.longitude * Math.PI / 180) * 6378137, 6378137 * Math.log(Math.tan(Math.PI / 4 + Math.max(-85.0511, Math.min(85.0511, p.latitude)) * Math.PI / 360)))),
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
  }, [territory, view, width, height, now, selectedRunId, tileTemplate, latitude, draftRoute]);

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

  return (
    <View
      style={[styles.frame, { height }]}
      onLayout={onLayout}
      accessibilityLabel="Territory map"
      {...responder.panHandlers}
    >
      {layers
        ? layers.tiles.map((t) => (
            <Image
              key={`${t.z}/${t.x}/${t.y}`}
              source={{ uri: tileUrl(tileTemplate ?? '', t) }}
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

          {layers.cells.staleLoop ? (
            <Path d={layers.cells.staleLoop} fill="#94A3B8" fillOpacity={0.1} />
          ) : null}
          {layers.cells.stalePath ? (
            <Path d={layers.cells.stalePath} fill="#94A3B8" fillOpacity={0.22} />
          ) : null}
          {layers.cells.fadingLoop ? (
            <Path d={layers.cells.fadingLoop} fill={accent} fillOpacity={0.16} />
          ) : null}
          {layers.cells.fadingPath ? (
            <Path d={layers.cells.fadingPath} fill={accent} fillOpacity={0.3} />
          ) : null}
          {layers.cells.freshLoop ? (
            <Path
              d={layers.cells.freshLoop}
              fill={accent}
              fillOpacity={0.3}
              stroke="rgba(255,255,255,0.14)"
              strokeWidth={0.7}
            />
          ) : null}
          {layers.cells.freshPath ? (
            <Path
              d={layers.cells.freshPath}
              fill={accent}
              fillOpacity={0.62}
              stroke="rgba(255,255,255,0.3)"
              strokeWidth={0.8}
            />
          ) : null}

          {layers.routes ? (
            <Path
              d={layers.routes}
              stroke="#FFFFFF"
              strokeOpacity={0.6}
              strokeWidth={1.6}
              fill="none"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null}

          {layers.draft ? <Path d={`M ${layers.draft.replace(/ /g, ' L ')}`} stroke={palette.accent} strokeWidth={4} fill="none" strokeDasharray="7 5" strokeLinecap="round" /> : null}
          {layers.draftPoints?.map((point, index) => <Circle key={`draft-${index}`} cx={point[0]} cy={point[1]} r={5} fill={palette.accent} stroke="#FFFFFF" strokeWidth={1.5} />)}

          {layers.selected ? (
            <Path d={layers.selected} stroke="#FFFFFF" strokeWidth={2} fill="none" />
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

          {layers.here ? (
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
        <View style={styles.scale} pointerEvents="none">
          <View style={[styles.scaleLine, { width: layers.bar.px }]} />
          <Text style={styles.scaleText}>{layers.bar.label}</Text>
        </View>
      ) : null}

      {tileTemplate && attribution ? (
        <Text style={styles.attribution} pointerEvents="none">
          {attribution}
        </Text>
      ) : null}

      <View style={styles.controls}>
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
      </View>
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
