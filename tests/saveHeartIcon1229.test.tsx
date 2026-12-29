import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('react-native-svg', () => import('./mocks/svg'));
vi.mock('expo-image', () => ({ Image: () => null }));
vi.mock('@expo/vector-icons', () => import('./mocks/vectorIcons'));

import { SaveHeartIcon } from '../components/ui/SaveHeartIcon';
import { ApartmentCardActionBar } from '../components/ApartmentCardActionBar';

describe('listing save heart icon', () => {
  it('renders an outline heart when unsaved and a coral filled heart when saved', () => {
    const off = renderToStaticMarkup(<SaveHeartIcon saved={false} size={16} color="#111111" />);
    const on = renderToStaticMarkup(<SaveHeartIcon saved size={16} color="#111111" />);
    expect(off).toContain('M20.84 4.61');
    expect(off).toContain('stroke="#111111"');
    expect(off).not.toContain('#FF5A4A');
    expect(on).toContain('M20.84 4.61');
    expect(on).toContain('fill="#FF5A4A"');
    expect(on).toContain('stroke="#FF5A4A"');
  });

  it('keeps the action bar accessibility labels in both states', () => {
    const props = { onSave: () => {}, onInterested: () => {}, onSuper: () => {} };
    const off = renderToStaticMarkup(<ApartmentCardActionBar {...props} saved={false} />);
    const on = renderToStaticMarkup(<ApartmentCardActionBar {...props} saved />);
    expect(off).toContain('aria-label="Save listing"');
    expect(on).toContain('aria-label="Remove from saved listings"');
    expect(off).toContain('>Save<');
    expect(on).toContain('>Saved<');
    expect(on).toContain('fill="#FF5A4A"');
  });
});
