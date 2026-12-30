/**
 * General 301 rule for venue pages whose URL changed after Google had already found them: a venue
 * that moved municipality keeps its slug, and a renamed Zwemwater.nl spot keeps its spot number.
 * The hand-made map in legacy-redirects.ts still wins; this covers the moves it has not listed yet.
 * The index is published at build time from the same venue rows as the pages (see
 * src/pages/data/venue-paths.json.ts), so it never points at a page that was not built.
 */

/** [municipality slug, venue slug, Zwemwater.nl spot number or null] for one built venue page. */
export type VenuePathTuple = readonly [municipalitySlug: string, slug: string, spotId: string | null];

/** Current path for an outdated venue path, or null when the path is current, unknown or ambiguous. */
export type MovedVenueResolver = (pathname: string) => string | null;

const VENUE_PAGE_PATH = /^\/zwembad\/([a-z0-9-]+)\/([a-z0-9-]+)$/;
const ZWEMWATER_VENUE_ID = /^venue-zw-(\d+)$/;
const TRAILING_SPOT_ID = /-(\d{5,})$/;

export function isVenuePagePath(pathname: string): boolean {
  return VENUE_PAGE_PATH.test(pathname);
}

export function toVenuePathTuple(venue: { id: string; municipality_slug: string; slug: string }): VenuePathTuple {
  return [venue.municipality_slug, venue.slug, ZWEMWATER_VENUE_ID.exec(venue.id)?.[1] ?? null];
}

export function parseVenuePathTuples(value: unknown): VenuePathTuple[] | null {
  if (!Array.isArray(value)) return null;
  const tuples: VenuePathTuple[] = [];
  for (const entry of value) {
    if (
      !Array.isArray(entry) ||
      entry.length !== 3 ||
      typeof entry[0] !== 'string' ||
      typeof entry[1] !== 'string' ||
      (entry[2] !== null && typeof entry[2] !== 'string')
    ) {
      return null;
    }
    tuples.push([entry[0], entry[1], entry[2]]);
  }
  return tuples;
}

export function createMovedVenueResolver(tuples: readonly VenuePathTuple[]): MovedVenueResolver {
  const currentPaths = new Set<string>();
  const pathsBySlug = new Map<string, string[]>();
  const pathBySpotId = new Map<string, string>();

  for (const [municipalitySlug, slug, spotId] of tuples) {
    const path = `/zwembad/${municipalitySlug}/${slug}`;
    currentPaths.add(path);
    pathsBySlug.set(slug, [...(pathsBySlug.get(slug) ?? []), path]);
    if (spotId !== null) pathBySpotId.set(spotId, path);
  }

  return (pathname) => {
    const match = VENUE_PAGE_PATH.exec(pathname);
    if (!match || currentPaths.has(pathname)) return null;
    const slug = match[2];

    const spotId = TRAILING_SPOT_ID.exec(slug)?.[1];
    const bySpot = spotId === undefined ? undefined : pathBySpotId.get(spotId);
    if (bySpot !== undefined) return bySpot;

    const bySlug = pathsBySlug.get(slug) ?? [];
    return bySlug.length === 1 ? bySlug[0] : null;
  };
}
