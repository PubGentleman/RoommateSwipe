import React from 'react';
import Svg, { Circle, Path, Rect, Polyline } from 'react-native-svg';

type Shape = { p?: string; c?: [number, number, number]; r?: [number, number, number, number, number]; l?: string };

const ICONS: Record<string, Shape[]> = {
  groceries: [{ p: 'M4 9h16l-1.6 10.2a2 2 0 0 1-2 1.8H7.6a2 2 0 0 1-2-1.8z' }, { p: 'M8.5 9L12 3.5 15.5 9' }, { p: 'M9.5 13v4M14.5 13v4' }],
  restaurants: [{ p: 'M7 3v7a2 2 0 0 0 4 0V3M9 12v9' }, { p: 'M16.5 3c-1.5 1.5-2 3.5-2 6 0 1.5.8 2.5 2 2.5V21' }],
  bars: [{ p: 'M5 4h14l-7 8z' }, { p: 'M12 12v7M8 20h8' }],
  parks: [{ p: 'M12 3l5 6h-3l4 5H6l4-5H7z' }, { p: 'M12 14v7' }],
  transit: [{ r: [5, 3, 14, 14, 3] }, { p: 'M5 11h14M9 21l1.5-4M15 21l-1.5-4' }],
  walk: [{ c: [13, 4.5, 1.8] }, { p: 'M11 21l1.5-5.5L10 13l1-5 3.5 2 2.5 1.5' }, { p: 'M10 13l-2.5 3.5M12.5 15.5L15 21' }],
  car: [{ p: 'M4 16v-4l2-5h12l2 5v4' }, { p: 'M4 12h16' }, { c: [7.5, 16.5, 1.5] }, { c: [16.5, 16.5, 1.5] }],
  bike: [{ c: [6, 16.5, 3.5] }, { c: [18, 16.5, 3.5] }, { p: 'M6 16.5l4-7h5l3 7M10 9.5L8.5 6H6M15 9.5l-2 7' }],
  building: [{ r: [5, 3, 14, 18, 1.5] }, { p: 'M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M10 21v-3h4v3' }],
  paw: [{ c: [6, 10, 2] }, { c: [10, 6, 2] }, { c: [14.5, 6, 2] }, { c: [18.5, 10, 2] }, { p: 'M12 11c-3 0-5.5 3-5.5 5.5 0 1.7 1.3 2.5 2.8 2.5 1 0 1.8-.5 2.7-.5s1.7.5 2.7.5c1.5 0 2.8-.8 2.8-2.5C17.5 14 15 11 12 11z' }],
  key: [{ c: [8, 15, 4] }, { p: 'M11 12l9-9M17 6l2 2M14.5 8.5l2 2' }],
  bed: [{ p: 'M3 18v-7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7' }, { p: 'M3 15h18M3 18v2M21 18v2' }, { p: 'M6 9V7a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2' }],
  bath: [{ p: 'M4 12h16v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z' }, { p: 'M6 12V5a2 2 0 0 1 4 0' }, { p: 'M7 19l-1 2M17 19l1 2' }],
  pin: [{ p: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z' }, { c: [12, 9.5, 2.5] }],
  bookmark: [{ p: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z' }],
  link: [{ p: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7' }, { p: 'M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7' }],
  arrow: [{ p: 'M5 12h14M13 6l6 6-6 6' }],
  left: [{ p: 'M15 18l-6-6 6-6' }],
  right: [{ p: 'M9 18l6-6-6-6' }],
  down: [{ p: 'M6 9l6 6 6-6' }],
  up: [{ p: 'M6 15l6-6 6 6' }],
  check: [{ p: 'M5 12.5l4.5 4.5L19 7.5' }],
  zap: [{ p: 'M13 2L3 14h9l-1 8 10-12h-9z' }],
  pencil: [{ p: 'M4 20h4L19 9l-4-4L4 16z' }],
  eye: [{ p: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z' }, { c: [12, 12, 3] }],
  info: [{ c: [12, 12, 10] }, { p: 'M12 16v-4M12 8h.01' }],
  grid: [{ r: [3, 3, 7, 7, 1] }, { r: [14, 3, 7, 7, 1] }, { r: [3, 14, 7, 7, 1] }, { r: [14, 14, 7, 7, 1] }],
  close: [{ p: 'M18 6L6 18M6 6l12 12' }],
  calendar: [{ r: [3, 4, 18, 18, 2] }, { p: 'M16 2v4M8 2v4M3 10h18' }],
  message: [{ p: 'M21 11.5a8.4 8.4 0 0 1-9 8.5 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7A8.4 8.4 0 0 1 4 11.5 8.5 8.5 0 0 1 12.5 3 8.5 8.5 0 0 1 21 11.5z' }],
  heart: [{ p: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z' }],
  star: [{ p: 'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21 7 14.2 2 9.3l6.9-1z' }],
};

export function BatchIcon({ name, size = 16, color = '#111111', strokeWidth = 2, fill = 'none' }: { name: string; size?: number; color?: string; strokeWidth?: number; fill?: string }) {
  const shapes = ICONS[name] || [];
  const common = { stroke: color, strokeWidth, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      {shapes.map((s, i) => s.p ? <Path key={i} d={s.p} {...common} />
        : s.c ? <Circle key={i} cx={s.c[0]} cy={s.c[1]} r={s.c[2]} {...common} />
        : s.r ? <Rect key={i} x={s.r[0]} y={s.r[1]} width={s.r[2]} height={s.r[3]} rx={s.r[4]} {...common} />
        : <Polyline key={i} points={s.l} {...common} />)}
    </Svg>
  );
}
