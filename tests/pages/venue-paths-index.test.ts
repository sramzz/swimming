import { describe, it, expect } from 'vitest';
import { getBuildDatabase } from '@/db/runtime-db';
import { listAllVenues } from '@/db/queries';
import { createMovedVenueResolver, parseVenuePathTuples } from '@/domain/moved-venue-redirects';
import { GET as getVenuePathIndex } from '@/pages/data/venue-paths.json';

describe('/data/venue-paths.json (index the Worker redirects moved venues from)', () => {
  it('lists every built venue page exactly once, with its Zwemwater.nl spot number', async () => {
    const response = getVenuePathIndex();
    const tuples = parseVenuePathTuples(await response.json());

    const db = getBuildDatabase();
    const venues = listAllVenues(db);
    db.close();

    expect(response.headers.get('Content-Type')).toContain('application/json');
    expect(tuples).not.toBeNull();
    const paths = (tuples ?? []).map(([city, slug]) => `/zwembad/${city}/${slug}`);
    expect(new Set(paths)).toEqual(new Set(venues.map((v) => `/zwembad/${v.municipality_slug}/${v.slug}`)));
    expect(paths).toHaveLength(venues.length);
    expect(createMovedVenueResolver(tuples ?? [])('/zwembad/den-helder/julianadorp-39322')).toBe(
      '/zwembad/den-helder/julianadorp-zanddijk-39322'
    );
  });
});
