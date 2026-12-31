// Official Feather icon shapes (feather-icons, MIT), rendered as SVG on web, iOS and Android.
import React from 'react';
import Svg, { Path, Circle, Line, Polyline, Rect, Polygon } from 'react-native-svg';

export type SidebarIconName = 'home' | 'inbox' | 'bell' | 'map' | 'credit-card' | 'gift' | 'settings' | 'help-circle' | 'x' | 'repeat' | 'log-out';

const stroke = { stroke: '#111111', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none', strokeOpacity: 1 } as const;

/** Feather icons: 1.8px stroke on the 24px grid, drawn at the sidebar's 22px size. */
export default function SidebarFeatherIcon({ name, size = 22 }: { name: SidebarIconName; size?: number }) {
  const icons: Record<SidebarIconName, React.ReactNode> = {
    'home': <>
      <Path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" {...stroke} />
      <Polyline points="9 22 9 12 15 12 15 22" {...stroke} />
    </>,
    'inbox': <>
      <Polyline points="22 12 16 12 14 15 10 15 8 12 2 12" {...stroke} />
      <Path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" {...stroke} />
    </>,
    'bell': <>
      <Path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" {...stroke} />
      <Path d="M13.73 21a2 2 0 0 1-3.46 0" {...stroke} />
    </>,
    'map': <>
      <Polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" {...stroke} />
      <Line x1="8" y1="2" x2="8" y2="18" {...stroke} />
      <Line x1="16" y1="6" x2="16" y2="22" {...stroke} />
    </>,
    'credit-card': <>
      <Rect x="1" y="4" width="22" height="16" rx="2" ry="2" {...stroke} />
      <Line x1="1" y1="10" x2="23" y2="10" {...stroke} />
    </>,
    'gift': <>
      <Polyline points="20 12 20 22 4 22 4 12" {...stroke} />
      <Rect x="2" y="7" width="20" height="5" {...stroke} />
      <Line x1="12" y1="22" x2="12" y2="7" {...stroke} />
      <Path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z" {...stroke} />
      <Path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z" {...stroke} />
    </>,
    'settings': <>
      <Circle cx="12" cy="12" r="3" {...stroke} />
      <Path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" {...stroke} />
    </>,
    'help-circle': <>
      <Circle cx="12" cy="12" r="10" {...stroke} />
      <Path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" {...stroke} />
      <Line x1="12" y1="17" x2="12.01" y2="17" {...stroke} />
    </>,
    'x': <>
      <Line x1="18" y1="6" x2="6" y2="18" {...stroke} />
      <Line x1="6" y1="6" x2="18" y2="18" {...stroke} />
    </>,
    'repeat': <>
      <Polyline points="17 1 21 5 17 9" {...stroke} />
      <Path d="M3 11V9a4 4 0 0 1 4-4h14" {...stroke} />
      <Polyline points="7 23 3 19 7 15" {...stroke} />
      <Path d="M21 13v2a4 4 0 0 1-4 4H3" {...stroke} />
    </>,
    'log-out': <>
      <Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" {...stroke} stroke="#C62F28" />
      <Polyline points="16 17 21 12 16 7" {...stroke} stroke="#C62F28" />
      <Line x1="21" y1="12" x2="9" y2="12" {...stroke} stroke="#C62F28" />
    </>,
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" opacity={1} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {icons[name]}
    </Svg>
  );
}
