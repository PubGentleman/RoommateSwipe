import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';

vi.mock('expo-image', () => ({ Image: (props: any) => React.createElement('img', { src: props.source?.uri ?? '' }) }));
vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));
vi.mock('react-native-svg', () => import('./mocks/svg'));

import { FitReasonLine } from '../components/pi/SortedByFitBar';
import { discoverSignupNudgeAfter } from '../utils/discoverSignupNudge';

const root = path.resolve(__dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const text = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/<[^>]+>/g, '').replace(/<!-- -->/g, '');

describe('Discover card match line', () => {
  it('leads with the match percentage', () => {
    const out = text(<FitReasonLine score={100} reason="$1,400/mo, within your $2,500 budget · available by your move-in date" />);
    expect(out).toContain('100% match · $1,400/mo, within your $2,500 budget · available by your move-in date');
    expect(out).not.toContain('Fit 100%');
  });
  it('keeps a zero score and omits a missing score', () => {
    expect(text(<FitReasonLine score={0} reason="Reason" />)).toContain('0% match · Reason');
    expect(text(<FitReasonLine score={null} reason="Reason" />)).not.toContain('match');
  });
  it('uses the shared line on Discover and the native Places screen', () => {
    expect(read('screens/web/WebExploreScreen.tsx')).toContain('<FitReasonLine');
    expect(read('screens/renter/ExploreScreen.tsx')).toContain('<FitReasonLine');
  });
});

describe('Discover signed-out nudge placement', () => {
  it('places the nudge after the last card when there are fewer results than the first slot', () => {
    expect(discoverSignupNudgeAfter(7, 4)).toEqual([7]);
    for (const columns of [1, 2, 3, 4]) {
      for (let count = 1; count <= (columns >= 4 ? 8 : 6); count++) {
        expect(discoverSignupNudgeAfter(count, columns)).toEqual([count]);
      }
    }
  });
  it('shows at most two nudges on long lists', () => {
    expect(discoverSignupNudgeAfter(23, 4)).toEqual([8]);
    expect(discoverSignupNudgeAfter(23, 3)).toEqual([6]);
    expect(discoverSignupNudgeAfter(24, 4)).toEqual([8, 24]);
    expect(discoverSignupNudgeAfter(60, 1)).toEqual([6, 24]);
  });
  it('wires placement and the empty-results nudge into Discover, respecting sign-in and dismissal', () => {
    const src = read('screens/web/WebExploreScreen.tsx');
    expect(discoverSignupNudgeAfter(0, 4)).toEqual([]);
    expect(src).toContain('discoverSignupNudgeAfter(displayListings.length, marketCols)');
    expect(src).toContain("loadState === 'ready' && filteredListings.length === 0 && !authUser && !nudgeDismissal.dismissed");
    expect(src).toContain('const showNudgeHere = !authUser && !nudgeDismissal.dismissed');
  });
});
