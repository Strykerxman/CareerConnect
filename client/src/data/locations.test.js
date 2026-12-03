
import { describe, it, expect } from 'vitest';

import {
  searchLocations,
  isKnownLocation
} from './locations.js';

import {
  canonicalizeLocation
} from './locationNormalization.js';

const MONTREAL = 'Montréal, QC, Canada';

describe('Location autocomplete', () => {
  it.each([
    'Montreal',
    'Montréal',
    'Montreal CA',
    'Montreal Canada',
    'Montreal QC'
  ])('finds Montréal when searching %s', query => {
    expect(
      searchLocations(query).map(city => city.label)
    ).toContain(MONTREAL);
  });

  it('returns no results for an unknown city', () => {
    expect(searchLocations('xyzabc')).toEqual([]);
  });

  it('distinguishes cities with identical names', () => {
    const results = searchLocations('Montreal')
      .map(city => city.label);

    expect(results).toContain(MONTREAL);
    expect(results).toContain(
      'Montreal, WI, United States'
    );
  });

  it('recognizes standardized locations', () => {
    expect(isKnownLocation(MONTREAL)).toBe(true);
    expect(isKnownLocation('abc123')).toBe(false);
  });
});

describe('Location normalization', () => {
  it.each([
    'Montreal, QC',
    'Montreal, CA',
    'Montreal, Canada',
    'Montréal, Québec',
    'Montreal, QC, Canada'
  ])('normalizes %s consistently', value => {
    expect(canonicalizeLocation(value))
      .toBe(MONTREAL);
  });

  it('preserves ambiguous locations', () => {
    expect(canonicalizeLocation('Montreal'))
      .toBe('Montreal');
  });

  it('preserves unknown legacy locations', () => {
    expect(canonicalizeLocation('Remote'))
      .toBe('Remote');
  });

  it('handles empty values', () => {
    expect(canonicalizeLocation('')).toBe('');
  });
});
