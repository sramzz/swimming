import { describe, it, expect } from 'vitest';
import { findUnsourcedClaims, UNSOURCED_CLAIM_PHRASES } from '@/domain/unsourced-claims';

describe('findUnsourcedClaims', () => {
  it('returns the unsourced phrases found in the HTML', () => {
    expect(findUnsourcedClaims('<p>Vandaag gesloten</p><p>Officiële tarieven 2026.</p>')).toEqual([
      'Vandaag',
      'Officiële tarieven',
    ]);
  });

  it('returns nothing for clean HTML', () => {
    expect(findUnsourcedClaims('<p>Rooster niet gecontroleerd</p>')).toEqual([]);
  });

  it('reports a repeated phrase once and matches case-sensitively', () => {
    expect(findUnsourcedClaims('momenteel momenteel vandaag')).toEqual(['momenteel']);
  });

  it('lists every phrase only once', () => {
    expect(new Set(UNSOURCED_CLAIM_PHRASES).size).toBe(UNSOURCED_CLAIM_PHRASES.length);
  });
});
