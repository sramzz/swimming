import { describe, it, expect } from 'vitest';
import { getBuildDatabase } from '@/db/runtime-db';
import {
  listAllVenues,
  listVenuesByCity,
  listVenuesByWoonplaats,
  type VenueRow,
} from '@/db/queries';

/**
 * Listings must not depend on SQLite's physical row order. Venues used to be ordered by an
 * invented star rating; with unsourced ratings removed (see no-unsourced-ratings.test.ts) every
 * non-gold venue ties, so the order needs an explicit, predictable tiebreaker: name (A–Z, ASCII
 * case-insensitive like SQLite NOCASE), then id. Otherwise hub pages and the homepage could
 * reshuffle between builds for no reason.
 */

function nocaseKey(name: string): string {
  return name.replace(/[A-Z]/g, (c) => c.toLowerCase());
}

function compareCodeUnits(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function expectedOrder(venues: VenueRow[]): string[] {
  return [...venues]
    .sort((a, b) => {
      const gold = Number(b.enrichment_tier === 'GOLD_STANDARD') - Number(a.enrichment_tier === 'GOLD_STANDARD');
      if (gold !== 0) return gold;
      const rated = Number(b.rating_score !== null) - Number(a.rating_score !== null);
      if (rated !== 0) return rated;
      const score = (b.rating_score ?? 0) - (a.rating_score ?? 0);
      if (score !== 0) return score;
      return compareCodeUnits(nocaseKey(a.name), nocaseKey(b.name)) || compareCodeUnits(a.id, b.id);
    })
    .map((v) => v.id);
}

describe('venue listing order', () => {
  const db = getBuildDatabase();

  it('orders all venues by tier, then name and id', () => {
    const venues = listAllVenues(db);
    expect(venues.map((v) => v.id)).toEqual(expectedOrder(venues));
  });

  it('orders a municipality hub by tier, then name and id', () => {
    const venues = listVenuesByCity(db, 'amsterdam');
    expect(venues.length).toBeGreaterThan(10);
    expect(venues.map((v) => v.id)).toEqual(expectedOrder(venues));
  });

  it('orders a woonplaats listing by tier, then name and id', () => {
    const venues = listVenuesByWoonplaats(db, 'amsterdam');
    expect(venues.length).toBeGreaterThan(10);
    expect(venues.map((v) => v.id)).toEqual(expectedOrder(venues));
  });
});
