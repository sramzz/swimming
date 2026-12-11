import type { APIRoute } from 'astro';
import { getBuildDatabase } from '../../db/runtime-db';
import { listAllVenues } from '../../db/queries';
import { toHomepageVenue } from '../../domain/homepage-venues';

/**
 * Full venue dataset for the homepage islands, fetched after hydration (see
 * src/domain/homepage-venues.ts). Built statically alongside the HTML so both stay consistent.
 */
export const GET: APIRoute = () => {
  const db = getBuildDatabase();
  const venues = listAllVenues(db).map(toHomepageVenue);
  db.close();

  return new Response(JSON.stringify(venues), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
    },
  });
};
