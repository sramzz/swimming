import { getBuildDatabase } from '../../db/runtime-db';
import { listAllVenues } from '../../db/queries';
import { toVenuePathTuple } from '../../domain/moved-venue-redirects';

/**
 * Every built venue page as [municipality slug, venue slug, Zwemwater.nl spot number]. The Worker reads it
 * to 301 venue URLs that moved municipality or were renamed (src/domain/moved-venue-redirects.ts). Built
 * from the same rows as /zwembad/[stad]/[slug], so a redirect can only point at a page that exists.
 */
export const GET = (): Response => {
  const db = getBuildDatabase();
  const tuples = listAllVenues(db).map(toVenuePathTuple);
  db.close();

  return new Response(JSON.stringify(tuples), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
