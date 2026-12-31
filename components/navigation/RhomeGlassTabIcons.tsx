import React from 'react';
import Svg, { Path } from 'react-native-svg';
import { Feather } from '../VectorIcons';

// Original Rhome icons for the glass tab bar (direction D). 24 x 24 grid.
// Roommates: Feather users (two people only). Groups: three people, center person leading.
export type RhomeIconName = 'Places' | 'Dashboard' | 'Roommates' | 'Groups' | 'Messages';
export type RhomeIconPath = { d: string; mode: 'stroke' | 'fill'; fillRule?: 'evenodd' | 'nonzero' };
const s = (d: string): RhomeIconPath => ({ d, mode: 'stroke' });
const f = (d: string): RhomeIconPath => ({ d, mode: 'fill', fillRule: 'evenodd' });

// Feather users geometry; the circle is represented by two arcs.
const featherUsers: RhomeIconPath[] = [
  s('M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2'),
  s('M13 7a4 4 0 1 1-8 0a4 4 0 1 1 8 0'),
  s('M23 21v-2a4 4 0 0 0-3-3.87'),
  s('M16 3.13a4 4 0 0 1 0 7.75'),
];

export const rhomeGlassTabIcons: Record<RhomeIconName, { outline: RhomeIconPath[]; solid: RhomeIconPath[] }> = {
  Places: {
    outline: [
      s('M12 2.8C7.7 2.8 4.5 6.1 4.5 10.2C4.5 14.9 9.4 19.6 11.2 21.1C11.7 21.5 12.3 21.5 12.8 21.1C14.6 19.6 19.5 14.9 19.5 10.2C19.5 6.1 16.3 2.8 12 2.8Z'),
      s('M8.8 10.3L12 7.5L15.2 10.3M9.8 9.8V13.6H14.2V9.8'),
    ],
    solid: [
      f('M12 2.8C7.7 2.8 4.5 6.1 4.5 10.2C4.5 14.9 9.4 19.6 11.2 21.1C11.7 21.5 12.3 21.5 12.8 21.1C14.6 19.6 19.5 14.9 19.5 10.2C19.5 6.1 16.3 2.8 12 2.8ZM8.6 10.2L12 7.3L15.4 10.2V13.7C15.4 14 15.2 14.2 14.9 14.2H13.1V11.8H10.9V14.2H9.1C8.8 14.2 8.6 14 8.6 13.7Z'),
    ],
  },
  Dashboard: {
    outline: [
      s('M5.2 3H8.8Q11 3 11 5.2V18.8Q11 21 8.8 21H5.2Q3 21 3 18.8V5.2Q3 3 5.2 3Z'),
      s('M15.7 3H18.8Q21 3 21 5.2V8.3Q21 10.5 18.8 10.5H15.7Q13.5 10.5 13.5 8.3V5.2Q13.5 3 15.7 3Z'),
      s('M15.7 13H18.8Q21 13 21 15.2V18.8Q21 21 18.8 21H15.7Q13.5 21 13.5 18.8V15.2Q13.5 13 15.7 13Z'),
    ],
    solid: [
      f('M5.2 3H8.8Q11 3 11 5.2V18.8Q11 21 8.8 21H5.2Q3 21 3 18.8V5.2Q3 3 5.2 3Z'),
      f('M15.7 3H18.8Q21 3 21 5.2V8.3Q21 10.5 18.8 10.5H15.7Q13.5 10.5 13.5 8.3V5.2Q13.5 3 15.7 3Z'),
      f('M15.7 13H18.8Q21 13 21 15.2V18.8Q21 21 18.8 21H15.7Q13.5 21 13.5 18.8V15.2Q13.5 13 15.7 13Z'),
    ],
  },
  Roommates: {
    outline: featherUsers,
    solid: featherUsers,
  },
  Groups: {
    outline: [
      s('M8.9 8.3a3.1 3.1 0 1 0 6.2 0a3.1 3.1 0 1 0 -6.2 0Z'),
      s('M7.8 20.2V18.1C7.8 15.5 9.5 14.1 12 14.1C14.5 14.1 16.2 15.5 16.2 18.1V20.2C16.2 20.8 15.8 21.1 15.2 21.1H8.8C8.2 21.1 7.8 20.8 7.8 20.2Z'),
      s('M2.7 7.2a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0 -4.6 0Z'),
      s('M16.7 7.2a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0 -4.6 0Z'),
      s('M2.2 17.6V15.9C2.2 13.6 3.6 12.3 5.8 12.3C6.8 12.3 7.6 12.5 8.2 12.9'),
      s('M21.8 17.6V15.9C21.8 13.6 20.4 12.3 18.2 12.3C17.2 12.3 16.4 12.5 15.8 12.9'),
    ],
    solid: [
      f('M8.4 8.3a3.6 3.6 0 1 0 7.2 0a3.6 3.6 0 1 0 -7.2 0Z'),
      f('M7.8 20.2V18.1C7.8 15.5 9.5 14.1 12 14.1C14.5 14.1 16.2 15.5 16.2 18.1V20.2C16.2 20.8 15.8 21.1 15.2 21.1H8.8C8.2 21.1 7.8 20.8 7.8 20.2Z'),
      f('M2.1 7.2a2.9 2.9 0 1 0 5.8 0a2.9 2.9 0 1 0 -5.8 0Z'),
      f('M16.1 7.2a2.9 2.9 0 1 0 5.8 0a2.9 2.9 0 1 0 -5.8 0Z'),
      f('M2.2 17.4V15.9C2.2 13.6 3.6 12.3 5.8 12.3C6.6 12.3 7.3 12.4 7.9 12.7C6.7 13.7 6.1 15.2 6.1 17.4V18.2H3C2.5 18.2 2.2 17.9 2.2 17.4Z'),
      f('M21.8 17.4V15.9C21.8 13.6 20.4 12.3 18.2 12.3C17.4 12.3 16.7 12.4 16.1 12.7C17.3 13.7 17.9 15.2 17.9 17.4V18.2H21C21.5 18.2 21.8 17.9 21.8 17.4Z'),
    ],
  },
  Messages: {
    outline: [
      s('M6.5 3.5H17.5C19.7 3.5 21.2 5 21.2 7.2V14.1C21.2 16.3 19.7 17.8 17.5 17.8H11.4L6.8 21.1C6.2 21.5 5.6 21.1 5.7 20.4L6 17.8C4 17.5 2.8 16.1 2.8 14.1V7.2C2.8 5 4.3 3.5 6.5 3.5Z'),
      s('M7.6 9H16.4M7.6 12.8H13.6'),
    ],
    solid: [
      f('M6.5 3.5H17.5C19.7 3.5 21.2 5 21.2 7.2V14.1C21.2 16.3 19.7 17.8 17.5 17.8H11.4L6.8 21.1C6.2 21.5 5.6 21.1 5.7 20.4L6 17.8C4 17.5 2.8 16.1 2.8 14.1V7.2C2.8 5 4.3 3.5 6.5 3.5ZM8.1 8.1H15.9Q16.8 8.1 16.8 9V9Q16.8 9.9 15.9 9.9H8.1Q7.2 9.9 7.2 9V9Q7.2 8.1 8.1 8.1ZM8.1 11.9H12.9Q13.8 11.9 13.8 12.8V12.8Q13.8 13.700000000000001 12.9 13.700000000000001H8.1Q7.2 13.700000000000001 7.2 12.8V12.8Q7.2 11.9 8.1 11.9Z'),
    ],
  },
};

export function RhomeGlassTabIcon({
  name,
  selected = false,
  size = 28,
  color,
}: {
  name: RhomeIconName;
  selected?: boolean;
  size?: number;
  color: string;
}) {
  if (name === 'Roommates') return <Feather name="users" size={24} color="#111111" />;
  const paths = rhomeGlassTabIcons[name][selected ? 'solid' : 'outline'];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      {paths.map((p, i) =>
        p.mode === 'stroke' ? (
          <Path key={i} d={p.d} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        ) : (
          <Path key={i} d={p.d} fill={color} fillRule={p.fillRule ?? 'nonzero'} />
        ),
      )}
    </Svg>
  );
}
