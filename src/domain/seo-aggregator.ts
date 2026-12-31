import type { VenueRow } from '../db/queries';
import { isStockPhotoUrl } from './venue-photos';

export type CityIntent = 'banenzwemmen' | 'zwemles' | 'buitenwater';
export const CITY_INTENTS: readonly CityIntent[] = ['banenzwemmen', 'zwemles', 'buitenwater'] as const;

export function shouldGenerateIndexableFacetPage(matchingVenuesCount: number): boolean {
  return matchingVenuesCount >= 1;
}

export function matchesIntent(venue: { venue_type: string }, intent: string): boolean {
  if (intent === 'buitenwater') {
    return (
      venue.venue_type === 'OPEN_WATER_NATURAL' ||
      venue.venue_type === 'INDOOR_AND_OUTDOOR' ||
      venue.venue_type === 'OUTDOOR_SEASONAL_POOL'
    );
  }
  return venue.venue_type !== 'OPEN_WATER_NATURAL';
}

export function getAvailableCityIntents(venues: Array<{ venue_type: string }>): CityIntent[] {
  return (['banenzwemmen', 'zwemles', 'buitenwater'] as const).filter((intent) =>
    shouldGenerateIndexableFacetPage(venues.filter((v) => matchesIntent(v, intent)).length),
  );
}

export function formatEuroCentsNl(cents: number): string {
  return `€ ${(cents / 100).toFixed(2).replace('.', ',')}`;
}

export interface CitySeoOptions {
  isWoonplaats?: boolean;
  municipalityName?: string | null;
}

export function formatCitySeoDisplayName(
  cityName: string,
  options?: CitySeoOptions
): string {
  if (options?.isWoonplaats && options.municipalityName) {
    const trimmedMun = options.municipalityName.trim();
    const trimmedCity = cityName.trim();
    if (trimmedMun.length > 0 && trimmedMun.toLowerCase() !== trimmedCity.toLowerCase()) {
      return `${cityName} (${trimmedMun})`;
    }
  }
  return cityName;
}

export function buildCityHubTitleNl(
  cityName: string,
  options?: CitySeoOptions
): string {
  return `Zwembaden in ${formatCitySeoDisplayName(cityName, options)} - Prijzen, Banenzwemmen & Zwemles | Zwemkaart.nl`;
}

export interface CitySeoSummaryInput {
  cityName: string;
  totalVenues: number;
  saltWaterCount: number;
  cheapestSinglePriceCents: number | null;
  shortestWaitlistWeeks: number | null;
}

export function buildCitySeoSummaryNl(
  input: CitySeoSummaryInput,
  options?: CitySeoOptions
): string {
  const displayName = formatCitySeoDisplayName(input.cityName, options);
  const saltClause = input.saltWaterCount > 0 ? ` (waaronder ${input.saltWaterCount} zwembaden met zoutelektrolyse)` : '';
  const parts: string[] = [`In ${displayName} zijn er ${input.totalVenues} zwemlocaties${saltClause}.`];

  if (input.cheapestSinglePriceCents !== null) {
    parts.push(
      `Een los entreekaartje kost vanaf ca. ${formatEuroCentsNl(input.cheapestSinglePriceCents)} (indicatie, niet gecontroleerd).`
    );
  }

  if (input.shortestWaitlistWeeks !== null && input.shortestWaitlistWeeks > 0) {
    parts.push(
      `Indicatie: de kortste wachttijd voor Zwemdiploma A in ${displayName} is ca. ${input.shortestWaitlistWeeks} weken (niet gecontroleerd).`
    );
  }

  return parts.join(' ');
}

export interface VenueJsonLdInput {
  name: string;
  slug: string;
  citySlug: string;
  cityName: string;
  streetAddress: string | null;
  postcode: string | null;
  lat: number;
  lng: number;
  ratingScore: number | null;
  ratingCount: number;
  /** Sourced only (Zwemwater.nl); null when unknown. */
  isAccessibleForFree: boolean | null;
  waterTreatment: string;
  images?: string[];
  description?: string | null;
  officialWebsiteUrl?: string | null;
}

export interface VenueJsonLdOutput {
  [key: string]: unknown;
  '@context': string;
  '@type': string;
  name: string;
  url: string;
  image?: string[];
  description?: string;
  sameAs?: string;
  isAccessibleForFree?: boolean;
  address: {
    '@type': string;
    streetAddress?: string;
    postalCode?: string;
    addressLocality: string;
    addressCountry: string;
  };
  geo: {
    '@type': string;
    latitude: number;
    longitude: number;
  };
  amenityFeature?: Array<{
    '@type': string;
    name: string;
    value: string;
  }>;
  aggregateRating?: {
    '@type': string;
    ratingValue: number;
    reviewCount: number;
    bestRating: number;
  };
}

/** TRADITIONAL_CHLORINE is the ingest default, not a sourced fact, so it has no label. */
const SOURCED_WATER_TREATMENT_NL: ReadonlyMap<string, string> = new Map([
  ['SALT_ELECTROLYSIS', 'Zoutelektrolyse'],
  ['UV_LOW_CHLORINE', 'UV / chloorarm'],
  ['NATURAL_UNTREATED', 'Natuurwater (onbehandeld)'],
]);

function toAbsoluteZwemkaartUrl(urlOrPath: string): string {
  if (urlOrPath.startsWith('http://') || urlOrPath.startsWith('https://')) {
    return urlOrPath;
  }
  return new URL(urlOrPath, 'https://zwemkaart.nl').toString();
}

export function buildVenueJsonLd(input: VenueJsonLdInput): VenueJsonLdOutput {
  const output: VenueJsonLdOutput = {
    '@context': 'https://schema.org',
    '@type': 'PublicSwimmingPool',
    name: input.name,
    url: `https://zwemkaart.nl/zwembad/${input.citySlug}/${input.slug}`,
    address: {
      '@type': 'PostalAddress',
      addressLocality: input.cityName,
      addressCountry: 'NL',
    },
    geo: {
      '@type': 'GeoCoordinates',
      latitude: input.lat,
      longitude: input.lng,
    },
  };

  const waterTreatmentNl = SOURCED_WATER_TREATMENT_NL.get(input.waterTreatment);
  if (waterTreatmentNl) {
    output.amenityFeature = [
      { '@type': 'LocationFeatureSpecification', name: 'Waterbehandeling', value: waterTreatmentNl },
    ];
  }

  if (input.images && input.images.length > 0) {
    output.image = input.images.map(toAbsoluteZwemkaartUrl);
  }
  if (input.description) {
    output.description = input.description;
  }
  if (input.officialWebsiteUrl) {
    output.sameAs = input.officialWebsiteUrl;
  }
  if (input.isAccessibleForFree !== null) {
    output.isAccessibleForFree = input.isAccessibleForFree;
  }

  if (input.streetAddress) {
    output.address.streetAddress = input.streetAddress;
  }
  if (input.postcode) {
    output.address.postalCode = input.postcode;
  }

  if (input.ratingScore !== null && input.ratingCount > 0) {
    output.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: input.ratingScore,
      reviewCount: input.ratingCount,
      bestRating: 5,
    };
  }

  return output;
}

export interface ItemListJsonLdInput {
  name: string;
  url: string;
  items: Array<{ name: string; url: string; image?: string }>;
}

export function buildItemListJsonLd(input: ItemListJsonLdInput): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: input.name,
    url: toAbsoluteZwemkaartUrl(input.url),
    numberOfItems: input.items.length,
    itemListElement: input.items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      url: toAbsoluteZwemkaartUrl(item.url),
      ...(item.image && !isStockPhotoUrl(item.image) ? { image: toAbsoluteZwemkaartUrl(item.image) } : {}),
    })),
  };
}

export interface CityIntentSeoMeta {
  title: string;
  h1: string;
  description: string;
}

export function buildCityIntentSeoMeta(
  cityName: string,
  intent: string,
  venueCount: number,
  options?: CitySeoOptions
): CityIntentSeoMeta {
  const displayName = formatCitySeoDisplayName(cityName, options);
  if (intent === 'banenzwemmen') {
    return {
      title: `Banenzwemmen in ${displayName} (${venueCount} baden & tijden) | Zwemkaart.nl`,
      h1: `Banenzwemmen in ${cityName}`,
      description: `Bekijk alle ${venueCount} zwembaden voor banenzwemmen in ${displayName}. Vergelijk vroege ochtendbanen, watertemperatuur, zoutelektrolyse en losse entreeprijzen.`,
    };
  }
  if (intent === 'zwemles') {
    return {
      title: `Zwemles A/B/C in ${displayName} (${venueCount} aanbieders & wachttijden) | Zwemkaart.nl`,
      h1: `Zwemles A/B/C in ${cityName}`,
      description: `Vergelijk ${venueCount} zwembaden en zwemscholen voor Zwem-ABC in ${displayName}, met indicaties van wachttijden en lestarieven.`,
    };
  }
  if (intent === 'buitenwater') {
    return {
      title: `Buitenzwemmen & Natuurwater in ${displayName} (${venueCount} locaties) | Zwemkaart.nl`,
      h1: `Buitenzwemmen & Natuurwater in ${cityName}`,
      description: `Ontdek ${venueCount} zwemwaterlocaties en buitenbaden in ${displayName}, met waarschuwingen en waterkwaliteit van Zwemwater.nl.`,
    };
  }
  return {
    title: `${intent} in ${displayName} | Zwemkaart.nl`,
    h1: `${intent} in ${cityName}`,
    description: `Overzicht van ${venueCount} zwemlocaties voor ${intent} in ${displayName}.`,
  };
}

export function buildVenuePageSeoMeta(
  venue: Pick<VenueRow, 'name' | 'venue_type' | 'street_address' | 'woonplaats_name' | 'zwemwater_metadata_json'>,
  municipalityName: string
): { title: string; description: string } {
  const trimmedVenueName = venue.name.trim();
  const trimmedMun = municipalityName.trim();
  const trimmedWp = venue.woonplaats_name?.trim();
  const locationLabel = trimmedWp || trimmedMun;

  const venueNameLower = trimmedVenueName.toLowerCase();
  const locLower = locationLabel.toLowerCase();
  const munLower = trimmedMun.toLowerCase();

  const containsLoc = venueNameLower.includes(locLower);
  const containsMun = trimmedMun.length > 0 && venueNameLower.includes(munLower);

  const qualifiedVenueName =
    containsLoc || containsMun ? trimmedVenueName : `${trimmedVenueName} (${locationLabel})`;

  const isOpenWater = venue.venue_type === 'OPEN_WATER_NATURAL';

  const title = isOpenWater
    ? `${qualifiedVenueName} - Zwemwaterkwaliteit, Blauwalg & Voorzieningen | Zwemkaart.nl`
    : `${qualifiedVenueName} - Prijzen, Banenzwemmen & Zwemles | Zwemkaart.nl`;

  let placeInText = locationLabel;
  if (trimmedWp && trimmedMun && trimmedWp.toLowerCase() !== trimmedMun.toLowerCase()) {
    placeInText = `${trimmedWp} (Gemeente ${trimmedMun})`;
  }

  const addressPart = venue.street_address?.trim()
    ? `, gevestigd aan ${venue.street_address.trim()}`
    : '';

  const openWaterSubject = `${qualifiedVenueName}${addressPart} in ${placeInText}`;
  // Name Zwemwater.nl as the source only when we hold its data for this venue.
  const openWaterDescription = venue.zwemwater_metadata_json
    ? `Zwemwaterkwaliteit, blauwalg-meldingen en voorzieningen van ${openWaterSubject}, met gegevens van Zwemwater.nl.`
    : `Locatie en voorzieningen van ${openWaterSubject}.`;

  const description = isOpenWater
    ? openWaterDescription
    : `Banenzwemmen, openingstijden, entreeprijzen en zwemles bij ${qualifiedVenueName}${addressPart} in ${placeInText}. Met indicatieve tijden en prijzen en een directe link naar de website van het zwembad.`;

  return { title, description };
}
