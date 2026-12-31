import { describe, expect, it } from 'vitest';
import { mapListingToProperty } from '../services/listingService';

describe('studio bedrooms survive mapping (CTO-242 fix 3)', () => {
  it('keeps bedrooms = 0 for a studio', () => {
    expect(mapListingToProperty({ id: 's', bedrooms: 0 }).bedrooms).toBe(0);
  });
  it('keeps other bedroom counts', () => {
    expect(mapListingToProperty({ id: 'a', bedrooms: 2 }).bedrooms).toBe(2);
  });
  it('falls back to 1 when bedrooms is null or missing', () => {
    expect(mapListingToProperty({ id: 'b', bedrooms: null }).bedrooms).toBe(1);
    expect(mapListingToProperty({ id: 'c' }).bedrooms).toBe(1);
  });
  it('still exposes the raw nullable count as bedroomsNum', () => {
    expect(mapListingToProperty({ id: 's', bedrooms: 0 }).bedroomsNum).toBe(0);
    expect(mapListingToProperty({ id: 'b', bedrooms: null }).bedroomsNum).toBeNull();
  });
});
