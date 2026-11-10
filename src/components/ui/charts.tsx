import React, { useState } from 'react';
import { LayoutChangeEvent, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { palette, themedStyles } from '../../constants/themes';
import { HeatCell } from '../../lib/fitness';

/* -------------------------------------------------------------------------- */
/*  Measuring                                                                 */
/* -------------------------------------------------------------------------- */

/** Width of a container, so a chart can fill it exactly. */
export function useMeasuredWidth(initial = 300): [number, (e: LayoutChangeEvent) => void] {
  const [width, setWidth] = useState(initial);

  const onLayout = (event: LayoutChangeEvent) => {
    const next = Math.floor(event.nativeEvent.layout.width);
    if (next > 0 && next !== width) setWidth(next);
  };

  return [width, onLayout];
}

/* -------------------------------------------------------------------------- */
/*  Line chart                                                                */
/* -------------------------------------------------------------------------- */

export type LineSeries = {
  values: number[];
  color: string;
  /** Draw a dot on every point. */
  dots?: boolean;
  dashed?: boolean;
  strokeWidth?: number;
};

/**
 * A simple multi-series line chart. All series share the x positions (one per
 * index), so pass the same number of values to each.
 */
export function LineChart({
  series,
  height = 170,
  target,
  targetColor = '#F87171',
  startLabel,
  endLabel,
  unit = '',
  decimals = 1,
  xValues,
}: {
  series: LineSeries[];
  /**
   * Optional x position for each index (e.g. days since the first point), so
   * unevenly spaced data is drawn to scale. Defaults to even spacing.
   */
  xValues?: number[];
  height?: number;
  /** A horizontal reference line, e.g. a goal weight. */
  target?: number;
  targetColor?: string;
  startLabel?: string;
  endLabel?: string;
  unit?: string;
  decimals?: number;
}) {
  const [width, onLayout] = useMeasuredWidth();

  const all = series.flatMap((s) => s.values);
  const count = Math.max(0, ...series.map((s) => s.values.length));

  if (count === 0) return <View onLayout={onLayout} style={{ height }} />;

  let min = Math.min(...all, ...(target !== undefined ? [target] : []));
  let max = Math.max(...all, ...(target !== undefined ? [target] : []));
  if (max - min < 1) {
    min -= 0.5;
    max += 0.5;
  }
  const pad = (max - min) * 0.1;
  min -= pad;
  max += pad;

  const padX = 8;
  const padY = 10;
  const innerW = Math.max(1, width - padX * 2);
  const innerH = Math.max(1, height - padY * 2);

  const xMin = xValues && xValues.length === count ? Math.min(...xValues) : 0;
  const xMax = xValues && xValues.length === count ? Math.max(...xValues) : count - 1;
  const xSpan = xMax - xMin;

  const xAt = (i: number) => {
    if (count === 1 || xSpan <= 0) return count === 1 ? width / 2 : padX + (i / (count - 1)) * innerW;
    const x = xValues && xValues.length === count ? xValues[i] : i;
    return padX + ((x - xMin) / xSpan) * innerW;
  };
  const yAt = (v: number) => padY + (1 - (v - min) / (max - min)) * innerH;

  const pathFor = (values: number[]) =>
    values
      .map((v, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)} ${yAt(v).toFixed(1)}`)
      .join(' ');

  const fmt = (v: number) => `${v.toFixed(decimals)}${unit}`;

  return (
    <View onLayout={onLayout}>
      <View style={{ height }}>
        <Svg width={width} height={height}>
          {[0.25, 0.5, 0.75].map((f) => (
            <Line
              key={f}
              x1={padX}
              x2={width - padX}
              y1={padY + innerH * f}
              y2={padY + innerH * f}
              stroke="rgba(255,255,255,0.07)"
              strokeWidth={1}
            />
          ))}

          {target !== undefined ? (
            <Line
              x1={padX}
              x2={width - padX}
              y1={yAt(target)}
              y2={yAt(target)}
              stroke={targetColor}
              strokeWidth={1.5}
              strokeDasharray="6 5"
            />
          ) : null}

          {series.map((s, si) =>
            s.values.length > 1 ? (
              <Path
                key={`line-${si}`}
                d={pathFor(s.values)}
                stroke={s.color}
                strokeWidth={s.strokeWidth ?? 2.5}
                strokeDasharray={s.dashed ? '5 4' : undefined}
                strokeLinejoin="round"
                strokeLinecap="round"
                fill="none"
              />
            ) : null,
          )}

          {series.map((s, si) =>
            s.dots || s.values.length === 1
              ? s.values.map((v, i) => (
                  <Circle
                    key={`dot-${si}-${i}`}
                    cx={xAt(i)}
                    cy={yAt(v)}
                    r={3.2}
                    fill={s.color}
                  />
                ))
              : null,
          )}
        </Svg>

        <Text style={[styles.axisMax, { top: 0 }]}>{fmt(max - pad)}</Text>
        <Text style={[styles.axisMax, { bottom: 0 }]}>{fmt(min + pad)}</Text>
      </View>

      {startLabel || endLabel ? (
        <View style={styles.axisRow}>
          <Text style={styles.axisText}>{startLabel ?? ''}</Text>
          <Text style={styles.axisText}>{endLabel ?? ''}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** A tiny trend line with no axes, for cards. */
export function Sparkline({
  values,
  width = 90,
  height = 30,
  color,
}: {
  values: number[];
  width?: number;
  height?: number;
  color?: string;
}) {
  if (values.length < 2) return <View style={{ width, height }} />;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = Math.max(max - min, 0.0001);
  const pad = 3;

  const d = values
    .map((v, i) => {
      const x = pad + (i / (values.length - 1)) * (width - pad * 2);
      const y = pad + (1 - (v - min) / range) * (height - pad * 2);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  const lastX = width - pad;
  const lastY = pad + (1 - (values[values.length - 1] - min) / range) * (height - pad * 2);

  return (
    <Svg width={width} height={height}>
      <Path
        d={d}
        stroke={color ?? palette.accent}
        strokeWidth={2}
        fill="none"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <Circle cx={lastX} cy={lastY} r={2.6} fill={color ?? palette.accent} />
    </Svg>
  );
}

/* -------------------------------------------------------------------------- */
/*  Bars                                                                      */
/* -------------------------------------------------------------------------- */

export type BarDatum = {
  label: string;
  value: number;
  /** Draw this bar in the accent colour instead of the muted one. */
  highlight?: boolean;
  /** Skip the value caption (e.g. a day with no data). */
  empty?: boolean;
};

/** Vertical bars with an optional target line. */
export function BarChart({
  data,
  height = 120,
  target,
  format = (v: number) => String(Math.round(v)),
}: {
  data: BarDatum[];
  height?: number;
  target?: number;
  format?: (value: number) => string;
}) {
  const max = Math.max(1, target ?? 0, ...data.map((d) => d.value));

  // Vertical budget: day labels underneath, a value caption above each bar,
  // and the rest for the bars themselves.
  const captionH = 16;
  const barAreaH = Math.max(40, height - 20 - captionH);

  return (
    <View>
      <View style={[styles.barsRow, { height: barAreaH + captionH }]}>
        {target !== undefined ? (
          <View
            pointerEvents="none"
            style={[styles.targetLine, { bottom: (target / max) * barAreaH }]}
          />
        ) : null}

        {data.map((d, i) => (
          <View key={`${d.label}-${i}`} style={[styles.barCol, { height: barAreaH + captionH }]}>
            <Text style={styles.barValue} numberOfLines={1}>
              {d.empty ? '' : format(d.value)}
            </Text>
            <View
              style={[
                styles.bar,
                {
                  height: d.empty ? 3 : Math.max(3, (d.value / max) * barAreaH),
                  backgroundColor: d.highlight ? palette.accent : palette.alpha(0.35),
                  opacity: d.empty ? 0.35 : 1,
                },
              ]}
            />
          </View>
        ))}
      </View>

      <View style={styles.labelsRow}>
        {data.map((d, i) => (
          <Text key={`${d.label}-l-${i}`} style={styles.barLabel}>
            {d.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*  Ring                                                                      */
/* -------------------------------------------------------------------------- */

function arcPath(cx: number, cy: number, r: number, fraction: number): string {
  const angle = Math.max(0.0001, Math.min(0.9999, fraction)) * Math.PI * 2;
  const startX = cx;
  const startY = cy - r;
  const endX = cx + r * Math.sin(angle);
  const endY = cy - r * Math.cos(angle);
  const large = angle > Math.PI ? 1 : 0;

  return `M ${startX} ${startY} A ${r} ${r} 0 ${large} 1 ${endX.toFixed(2)} ${endY.toFixed(2)}`;
}

/** A progress ring that starts at 12 o'clock. Children render in the middle. */
export function Ring({
  size = 84,
  stroke = 9,
  progress,
  color,
  children,
}: {
  size?: number;
  stroke?: number;
  /** 0 to 1 */
  progress: number;
  color?: string;
  children?: React.ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = size / 2;
  const p = Math.max(0, Math.min(1, progress));
  const tint = color ?? palette.accent;

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle
          cx={c}
          cy={c}
          r={r}
          stroke="rgba(255,255,255,0.12)"
          strokeWidth={stroke}
          fill="none"
        />
        {p >= 0.9999 ? (
          <Circle cx={c} cy={c} r={r} stroke={tint} strokeWidth={stroke} fill="none" />
        ) : p > 0 ? (
          <Path
            d={arcPath(c, c, r, p)}
            stroke={tint}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
          />
        ) : null}
      </Svg>
      <View style={styles.ringCenter} pointerEvents="none">
        {children}
      </View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/*  Heatmap                                                                   */
/* -------------------------------------------------------------------------- */

/** Weeks as columns (oldest left), Monday at the top. */
export function Heatmap({ grid, cell = 18, gap = 4 }: { grid: HeatCell[][]; cell?: number; gap?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap }}>
      {grid.map((week, wi) => (
        <View key={`week-${wi}`} style={{ gap }}>
          {week.map((c) => (
            <View
              key={c.key}
              style={{
                width: cell,
                height: cell,
                borderRadius: 5,
                backgroundColor: c.future
                  ? 'transparent'
                  : c.count === 0
                    ? 'rgba(255,255,255,0.06)'
                    : c.count === 1
                      ? palette.alpha(0.55)
                      : palette.accent,
                borderWidth: c.future ? 1 : 0,
                borderColor: 'rgba(255,255,255,0.08)',
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = themedStyles(() => ({
  axisMax: {
    position: 'absolute',
    left: 10,
    color: '#858B99',
    fontSize: 10,
    fontWeight: '700',
  },
  axisRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  axisText: { color: '#858B99', fontSize: 11 },

  barsRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  barValue: { color: '#C3C7D1', fontSize: 10, fontWeight: '700', height: 16, lineHeight: 16 },
  bar: { width: '62%', minWidth: 10, borderRadius: 6 },
  labelsRow: { flexDirection: 'row', gap: 6, marginTop: 4 },
  barLabel: { flex: 1, textAlign: 'center', color: '#858B99', fontSize: 11 },
  targetLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 0,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.35)',
    borderStyle: 'dashed',
  },

  ringCenter: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
