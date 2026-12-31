import { describe, it, expect } from 'vitest';
import { getBuildDatabase } from '@/db/runtime-db';
import { listAllVenues, type VenueRow } from '@/db/queries';
import { rankVenuesMultiCityRecommended } from '@/domain/multi-city-ranking';
import { filterValidMapVenues } from '@/domain/map-bounds';
import {
  HOMEPAGE_INITIAL_VENUE_COUNT,
  HOMEPAGE_VENUES_DATA_PATH,
  describeHomepageResults,
  hasSwimLessons,
  selectHomepageInitialVenues,
  toHomepageVenue,
} from '@/domain/homepage-venues';
import { parseVenuePhotos } from '@/domain/venue-photos';

/**
 * Why this exists: the homepage used to inline all ~1,600 venues twice as island props
 * (14.7 MB HTML). Googlebot only reads the first 2 MB of HTML, so the H1 and most links
 * were invisible to Google, and mobile users downloaded/parsed megabytes before interacting.
 * The homepage now server-renders only the first page of results and lazily loads the
 * full (slimmed) dataset from a static JSON file.
 */

function idsOf(list: VenueRow[]): string[] {
  return list.map((v) => v.id);
}

describe('homepage venue payload (toHomepageVenue)', () => {
  const venues = listAllVenues(getBuildDatabase());

  it('drops heavy fields that the homepage islands never read', () => {
    const withMetadata = venues.find((v) => v.zwemwater_metadata_json);
    expect(withMetadata).toBeDefined();

    const slim = toHomepageVenue(withMetadata!) as unknown as Record<string, unknown>;

    expect(slim).not.toHaveProperty('zwemwater_metadata_json');
    expect(slim).not.toHaveProperty('woonplaats_id');
    // Runtime-only DB columns (selected via v.*) must not leak into the public payload
    expect(slim).not.toHaveProperty('content_hash');
    expect(slim).not.toHaveProperty('created_at');
    expect(slim).not.toHaveProperty('scraper_source_url');
  });

  it('keeps every field used by the listing cards, filters, search and map', () => {
    const sample = venues[0];
    const slim = toHomepageVenue(sample);

    expect(slim.id).toBe(sample.id);
    expect(slim.slug).toBe(sample.slug);
    expect(slim.municipality_slug).toBe(sample.municipality_slug);
    expect(slim.name).toBe(sample.name);
    expect(slim.venue_type).toBe(sample.venue_type);
    expect(slim.lat).toBe(sample.lat);
    expect(slim.lng).toBe(sample.lng);
    expect(parseVenuePhotos(slim)).toEqual(parseVenuePhotos(sample));
    expect(slim.woonplaats_slug).toBe(sample.woonplaats_slug);
    expect(slim.woonplaats_name).toBe(sample.woonplaats_name);
    expect(slim.rating_score).toBe(sample.rating_score);
    expect(slim.min_single_price_cents).toBe(sample.min_single_price_cents);
    expect(slim.default_temp_celsius).toBe(sample.default_temp_celsius);
    expect(slim.min_waitlist_weeks).toBe(sample.min_waitlist_weeks);
    expect(slim.primary_water_treatment).toBe(sample.primary_water_treatment);
  });

  it('shrinks the full dataset to well under the old inline payload', () => {
    const bytes = Buffer.byteLength(JSON.stringify(venues.map(toHomepageVenue)), 'utf-8');
    const fullBytes = Buffer.byteLength(JSON.stringify(venues), 'utf-8');
    expect(bytes).toBeLessThan(fullBytes * 0.8);
  });

  it('withholds badge and keurmerk labels that no source backs', () => {
    const delivered = toHomepageVenue({
      ...venues[0],
      venue_type: 'OUTDOOR_SEASONAL_POOL',
      featured_badge_nl: 'Populairste Keuze',
      municipal_keurmerk_label: 'Keurmerk Veilig & Schoon',
    });
    expect(delivered.featured_badge_nl).toBeNull();
    expect(delivered.municipal_keurmerk_label).toBeNull();
  });

  it('keeps labels that only describe the venue', () => {
    const delivered = toHomepageVenue({
      ...venues[0],
      venue_type: 'OUTDOOR_SEASONAL_POOL',
      featured_badge_nl: 'Verwarmd Buitenbad',
    });
    expect(delivered.featured_badge_nl).toBe('Verwarmd Buitenbad');
  });

  it('ships photo URLs only, never the stored captions the site does not show', () => {
    const delivered = venues.map(toHomepageVenue);
    const keys = new Set(
      delivered.flatMap((v) => (JSON.parse(v.hero_photos_json!) as object[]).map((photo) => Object.keys(photo).join()))
    );
    expect([...keys]).toEqual(['url']);
    expect(delivered.map(parseVenuePhotos)).toEqual(venues.map(parseVenuePhotos));
  });

  it('marks free access only on explicit Zwemwater.nl evidence, without shipping the fee text', () => {
    const openWater = { ...venues[0], venue_type: 'OPEN_WATER_NATURAL' as const };
    const free = toHomepageVenue({ ...openWater, zwemwater_metadata_json: '{"entranceFeeCode":"Openbaar onbetaald"}' });
    const restricted = toHomepageVenue({ ...openWater, zwemwater_metadata_json: '{"entranceFeeCode":"Alleen voor camping"}' });

    expect(free.is_explicitly_free).toBe(true);
    expect(restricted).not.toHaveProperty('is_explicitly_free');
    expect(JSON.stringify(free)).not.toContain('Openbaar onbetaald');
  });

  it('names a Zwemwater.nl warning without saying blauwalg', () => {
    const openWater = { ...venues[0], venue_type: 'OPEN_WATER_NATURAL' as const };
    expect(toHomepageVenue({ ...openWater, featured_badge_nl: 'Waarschuwing Blauwalg' }).featured_badge_nl).toBe(
      'Waarschuwing (Zwemwater.nl)'
    );
    expect(JSON.stringify(venues.map(toHomepageVenue))).not.toContain('Waarschuwing Blauwalg');
  });

  it('withholds operator names the ingest made up', () => {
    expect(toHomepageVenue({ ...venues[0], operator_name: 'Gemeente Utrecht Sportbedrijf' }).operator_name).toBeNull();
    expect(toHomepageVenue({ ...venues[0], operator_name: 'Sportfondsen Nederland' }).operator_name).toBe(
      'Sportfondsen Nederland'
    );
    expect(JSON.stringify(venues.map(toHomepageVenue))).not.toMatch(/Gemeente [^"]+ Sportbedrijf/);
  });

  it('serves the lazily loaded dataset from a stable static path', () => {
    expect(HOMEPAGE_VENUES_DATA_PATH).toBe('/data/homepage-venues.json');
  });
});

describe('homepage initial render (selectHomepageInitialVenues)', () => {
  const venues = listAllVenues(getBuildDatabase());
  const { listVenues, mapVenues } = selectHomepageInitialVenues(venues);

  it('server-renders exactly the first page of recommended venues', () => {
    expect(HOMEPAGE_INITIAL_VENUE_COUNT).toBe(24);
    expect(idsOf(listVenues)).toEqual(
      idsOf(rankVenuesMultiCityRecommended(venues).slice(0, HOMEPAGE_INITIAL_VENUE_COUNT))
    );
  });

  it('keeps the same first-page order when the island re-ranks only the initial subset', () => {
    // The island ranks whatever it holds; before the full dataset arrives it holds only this subset.
    expect(idsOf(rankVenuesMultiCityRecommended(listVenues).slice(0, 24))).toEqual(idsOf(listVenues));
  });

  it('gives the map the same 24 pins it showed when it received every venue', () => {
    const before = rankVenuesMultiCityRecommended(filterValidMapVenues(venues)).slice(0, 24);
    expect(idsOf(mapVenues)).toEqual(idsOf(before));
    expect(
      idsOf(rankVenuesMultiCityRecommended(filterValidMapVenues(mapVenues)).slice(0, 24))
    ).toEqual(idsOf(before));
  });

  it('uses slimmed venue objects for the server-rendered props too', () => {
    const leaked = [...listVenues, ...mapVenues].filter((v) => 'zwemwater_metadata_json' in v);
    expect(leaked).toEqual([]);
  });
});

describe('homepage result counts while the full dataset loads (describeHomepageResults)', () => {
  const base = { totalVenueCount: 1617, visibleCount: 24 };

  it('renders the same SSR heading and "load more" button as before for the default view', () => {
    expect(
      describeHomepageResults({ ...base, datasetState: 'initial', filteredCount: 24, isDefaultView: true })
    ).toEqual({ matchingCount: 1617, remainingCount: 1593, showEmptyState: false, showLoadingState: false });
  });

  it('does not show a wrong count, a "load more" or a false "no results" state for filtered views still loading', () => {
    expect(
      describeHomepageResults({ ...base, datasetState: 'initial', filteredCount: 0, isDefaultView: false })
    ).toEqual({ matchingCount: null, remainingCount: 0, showEmptyState: false, showLoadingState: true });
  });

  it('uses the real filtered count, remaining count and empty state once the dataset is complete', () => {
    expect(
      describeHomepageResults({ ...base, datasetState: 'complete', filteredCount: 0, isDefaultView: false })
    ).toEqual({ matchingCount: 0, remainingCount: 0, showEmptyState: true, showLoadingState: false });
    expect(
      describeHomepageResults({ ...base, datasetState: 'complete', filteredCount: 312, isDefaultView: false })
    ).toEqual({ matchingCount: 312, remainingCount: 288, showEmptyState: false, showLoadingState: false });
  });

  it('degrades to the server-rendered subset if the dataset request fails (no dead "load more")', () => {
    expect(
      describeHomepageResults({ ...base, datasetState: 'failed', filteredCount: 3, isDefaultView: false })
    ).toEqual({ matchingCount: 3, remainingCount: 0, showEmptyState: false, showLoadingState: false });
    expect(
      describeHomepageResults({ ...base, datasetState: 'failed', filteredCount: 24, isDefaultView: true })
    ).toEqual({ matchingCount: 1617, remainingCount: 0, showEmptyState: false, showLoadingState: false });
  });
});

describe('"Met zwemlessen" filter (hasSwimLessons)', () => {
  const db = getBuildDatabase();
  const venues = listAllVenues(db);
  const withOfferings = (
    db.prepare('SELECT DISTINCT venue_id FROM venue_swim_offerings').all() as Array<{ venue_id: string }>
  ).map((row) => row.venue_id);

  it('matches exactly the delivered venues that have lesson offerings', () => {
    expect(withOfferings.length).toBeGreaterThan(0);
    const matched = idsOf(venues.map(toHomepageVenue).filter(hasSwimLessons));
    expect(matched.sort()).toEqual([...withOfferings].sort());
  });

  it('ignores the NRZ licence flag', () => {
    const none = { min_waitlist_weeks: null, min_zwemles_monthly_cents: null };
    const licensedWithoutOfferings = { ...venues[0], ...none, is_nrz_licensed: 1 };
    expect(hasSwimLessons(licensedWithoutOfferings)).toBe(false);
    expect(hasSwimLessons({ ...venues[0], ...none, min_waitlist_weeks: 0 })).toBe(true);
    expect(hasSwimLessons({ ...venues[0], ...none, min_zwemles_monthly_cents: 0 })).toBe(true);
  });
});
