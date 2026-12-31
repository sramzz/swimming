import type { VenueRow } from '../db/queries';
import { isInferredOperatorName, isShowableVenueLabel, isZwemwaterFreeAccess, venueLabelNl } from './data-trust';
import { parseVenuePhotos } from './venue-photos';
import { filterValidMapVenues } from './map-bounds';
import { rankVenuesMultiCityRecommended } from './multi-city-ranking';

/**
 * Homepage venue delivery.
 *
 * The homepage server-renders only the first page of recommended venues and lazily loads the
 * full dataset from a static JSON file after hydration. Inlining all venues as island props made
 * the HTML 14.7 MB, beyond Googlebot's 2 MB fetch limit and far too heavy for mobile.
 */

export const HOMEPAGE_VENUES_DATA_PATH = '/data/homepage-venues.json';
export const HOMEPAGE_INITIAL_VENUE_COUNT = 24;

/** Deep link that opens the homepage sorted by distance ("Dichtbij mij"), used by hub pages. */
export const HOMEPAGE_NEAR_ME_PATH = '/?dichtbij=1';

export interface HomepageUrlState {
  query: string | null;
  citySlug: string | null;
  category: string | null;
  /** Start the existing "Dichtbij mij" geolocation sort on load. */
  nearMe: boolean;
}

/** Reads the homepage deep-link state from `location.search`; empty values count as absent. */
export function readHomepageUrlState(search: string): HomepageUrlState {
  const params = new URLSearchParams(search);
  return {
    query: params.get('q') || null,
    citySlug: params.get('stad') || null,
    category: params.get('cat') || null,
    nearMe: params.get('dichtbij') === '1',
  };
}

/**
 * True when the venue has lesson offerings: both fields are aggregates over
 * venue_swim_offerings, so they are null without any.
 */
export function hasSwimLessons(
  v: Pick<VenueRow, 'min_waitlist_weeks' | 'min_zwemles_monthly_cents'>
): boolean {
  return v.min_waitlist_weeks != null || v.min_zwemles_monthly_cents != null;
}

/**
 * Explicit allowlist projection of the fields the homepage islands read. Heavy or internal
 * columns (zwemwater metadata, content hashes, scraper URLs) never reach the browser, and new
 * database columns do not leak into the public payload by accident.
 */
export function toHomepageVenue(v: VenueRow): VenueRow {
  return {
    id: v.id,
    slug: v.slug,
    municipality_slug: v.municipality_slug,
    name: v.name,
    venue_type: v.venue_type,
    enrichment_tier: v.enrichment_tier,
    operational_state: v.operational_state,
    street_address: v.street_address,
    postcode_pc6: v.postcode_pc6,
    postcode_pc4: v.postcode_pc4,
    woonplaats_slug: v.woonplaats_slug,
    woonplaats_name: v.woonplaats_name,
    neighborhood_name: v.neighborhood_name,
    lat: v.lat,
    lng: v.lng,
    operator_name: isInferredOperatorName(v.operator_name) ? null : v.operator_name,
    is_nrz_licensed: v.is_nrz_licensed,
    is_knzb_affiliated: v.is_knzb_affiliated,
    municipal_keurmerk_label: isShowableVenueLabel(v.municipal_keurmerk_label, v.venue_type)
      ? v.municipal_keurmerk_label
      : null,
    primary_water_treatment: v.primary_water_treatment,
    has_wheelchair_lift: v.has_wheelchair_lift,
    has_accessible_changing: v.has_accessible_changing,
    parking_info_nl: v.parking_info_nl,
    ev_chargers_count: v.ev_chargers_count,
    transit_chips_json: v.transit_chips_json,
    municipal_pass_name: v.municipal_pass_name,
    municipal_pass_discount_nl: v.municipal_pass_discount_nl,
    google_maps_embed_url: v.google_maps_embed_url,
    google_maps_route_url: v.google_maps_route_url,
    official_website_url: v.official_website_url,
    official_tickets_url: v.official_tickets_url,
    rating_score: v.rating_score,
    rating_count: v.rating_count,
    min_single_price_cents: v.min_single_price_cents,
    // Only when true, to keep the payload small.
    ...(isZwemwaterFreeAccess(v.zwemwater_metadata_json) ? { is_explicitly_free: true } : {}),
    featured_badge_nl: venueLabelNl(v.featured_badge_nl, v.venue_type),
    // URLs only: parseVenuePhotos derives every caption, so stored captions would be dead weight.
    hero_photos_json: JSON.stringify(parseVenuePhotos(v).map(({ url }) => ({ url }))),
    lastmod_at: v.lastmod_at,
    default_temp_celsius: v.default_temp_celsius,
    default_basin_name_nl: v.default_basin_name_nl,
    min_waitlist_weeks: v.min_waitlist_weeks,
    min_zwemles_monthly_cents: v.min_zwemles_monthly_cents,
  };
}

/**
 * The venues needed for the server-rendered first paint: the first page of the recommended
 * listing, and the first 24 map pins (same selection the map made when it received every venue).
 */
export function selectHomepageInitialVenues(venues: VenueRow[]): {
  listVenues: VenueRow[];
  mapVenues: VenueRow[];
} {
  const listVenues = rankVenuesMultiCityRecommended(venues)
    .slice(0, HOMEPAGE_INITIAL_VENUE_COUNT)
    .map(toHomepageVenue);
  const mapVenues = rankVenuesMultiCityRecommended(filterValidMapVenues(venues))
    .slice(0, HOMEPAGE_INITIAL_VENUE_COUNT)
    .map(toHomepageVenue);
  return { listVenues, mapVenues };
}

/** Lifecycle of the lazily loaded dataset: initial (SSR subset) -> complete | failed. */
export type HomepageDatasetState = 'initial' | 'complete' | 'failed';

export interface HomepageResultsInput {
  datasetState: HomepageDatasetState;
  totalVenueCount: number;
  filteredCount: number;
  /** How many results the list currently shows ("load more" pages of 24). */
  visibleCount: number;
  /** No search query and no active filters/sort: every venue matches. */
  isDefaultView: boolean;
}

export interface HomepageResultsDescription {
  /** Number of matching venues to display, or null while it cannot be known yet. */
  matchingCount: number | null;
  /** Results still available behind the "load more" button (0 hides the button). */
  remainingCount: number;
  showEmptyState: boolean;
  showLoadingState: boolean;
}

/**
 * Decides which counts and states the listing may show while the full dataset is loading, so
 * users never see a wrong total or a false "no results" message.
 */
export function describeHomepageResults(input: HomepageResultsInput): HomepageResultsDescription {
  const { datasetState, totalVenueCount, filteredCount, visibleCount, isDefaultView } = input;

  if (datasetState === 'complete') {
    return {
      matchingCount: filteredCount,
      remainingCount: Math.max(0, filteredCount - visibleCount),
      showEmptyState: filteredCount === 0,
      showLoadingState: false,
    };
  }

  if (datasetState === 'initial') {
    // Default view: every venue matches, so the SSR heading and "load more" stay as they were.
    return {
      matchingCount: isDefaultView ? totalVenueCount : null,
      remainingCount: isDefaultView ? Math.max(0, totalVenueCount - visibleCount) : 0,
      showEmptyState: false,
      showLoadingState: filteredCount === 0,
    };
  }

  // failed: keep working with the server-rendered subset
  return {
    matchingCount: isDefaultView ? totalVenueCount : filteredCount,
    remainingCount: Math.max(0, filteredCount - visibleCount),
    showEmptyState: filteredCount === 0,
    showLoadingState: false,
  };
}
