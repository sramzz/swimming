/** Trust rules and visitor copy for unsourced or aging data. Pure: no I/O. */
import type { RegularSchedulePeriod, WaterQualityState } from '../db/queries';
import { swimSeasonLabelNl } from './swim-season';

export const SCHEDULE_FRESH_DAYS = 14;
const DAY_MS = 86_400_000;

export type DataTrust =
  | { level: 'VERIFIED'; verifiedAt: string; sourceLabel: string }
  | { level: 'UNVERIFIED' };

export function isFreshVerification(verifiedAt: string | null, nowMs: number): boolean {
  if (!verifiedAt) return false;
  const ageMs = nowMs - Date.parse(verifiedAt);
  // NaN (unparseable) fails both comparisons; a date over a day ahead is not evidence either.
  return ageMs >= -DAY_MS && ageMs <= SCHEDULE_FRESH_DAYS * DAY_MS;
}

export function classifyScheduleTrust(
  period: RegularSchedulePeriod | null,
  nowIso: string,
  sourceLabel: string
): DataTrust {
  if (
    period?.verification_state !== 'VERIFIED_PUBLISHED' ||
    !period.verified_at ||
    !isFreshVerification(period.verified_at, Date.parse(nowIso))
  ) {
    return { level: 'UNVERIFIED' };
  }
  return { level: 'VERIFIED', verifiedAt: period.verified_at, sourceLabel };
}

export function sourceLabelFromUrl(url: string | null): string {
  const fallback = 'website van het zwembad';
  if (!url) return fallback;
  try {
    return new URL(url).hostname.replace(/^www\./, '') || fallback;
  } catch {
    return fallback;
  }
}

const DUTCH_DATE = new Intl.DateTimeFormat('nl-NL', {
  timeZone: 'Europe/Amsterdam',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

export function formatDutchDate(isoInstantOrDate: string): string {
  return DUTCH_DATE.format(new Date(isoInstantOrDate));
}

/** Labels derived from Zwemwater.nl data; meaningful for open water only. */
const ZWEMWATER_LABELS = new Set([
  'Officiële Zwemplek',
  'Negatief Zwemadvies',
  'Waarschuwing Blauwalg',
  'Waarschuwing (Zwemwater.nl)',
  'Zwemverbod',
]);
const ZWEMWATER_QUALITY_PREFIX = /^EU Waterkwaliteit: /;

/** Open-water card chip. Name Zwemwater.nl only when the venue's badge came from its data. */
export function openWaterChipNl(featuredBadge: string | null | undefined): string {
  return featuredBadge && ZWEMWATER_LABELS.has(featuredBadge)
    ? 'Natuurwater • Zwemwater.nl'
    : 'Natuurwater';
}

/** Claims of endorsement, popularity or freshness that no source backs. */
const UNSOURCED_CLAIM =
  /offici|erken|certific|gecontroleerd|keurmerk|licentie|nrz|knzb|topsport|populair|direct beschikbaar|live|actue|mooiste|grootste|beste|award/i;

export function isShowableVenueLabel(label: string | null | undefined, venueType: string): boolean {
  if (!label) return false;
  if (ZWEMWATER_LABELS.has(label) || ZWEMWATER_QUALITY_PREFIX.test(label)) {
    return venueType === 'OPEN_WATER_NATURAL';
  }
  return !UNSOURCED_CLAIM.test(label);
}

/**
 * The label a visitor sees, or null. The ingest derives "Blauwalg" from a generic Zwemwater.nl
 * warning state, so the label names the source instead of the cause.
 */
export function venueLabelNl(label: string | null | undefined, venueType: string): string | null {
  if (!label || !isShowableVenueLabel(label, venueType)) return null;
  return label === 'Waarschuwing Blauwalg' ? 'Waarschuwing (Zwemwater.nl)' : label;
}

const INFERRED_OPERATOR_NAMES = new Set(['Rijkswaterstaat / Waterschap', 'Rijkswaterstaat / Provincie Noord-Holland']);

/** True for operator names the ingest filled in as a fallback rather than read from a source. */
export function isInferredOperatorName(name: string | null): boolean {
  return name !== null && (/^Gemeente .+ Sportbedrijf$/.test(name) || INFERRED_OPERATOR_NAMES.has(name));
}

const VENUE_TYPE_LABELS_NL: Record<string, string> = {
  INDOOR_ONLY: 'Overdekt zwembad',
  INDOOR_AND_OUTDOOR: 'Zwembad met binnen- en buitenbad',
  OUTDOOR_SEASONAL_POOL: 'Openluchtbad',
  SUBTROPICAL_PARADISE: 'Subtropisch zwembad',
  BOUTIQUE_SWIM_SCHOOL_POOL: 'Zwemschool met eigen bad',
  OPEN_WATER_NATURAL: 'Zwemwaterlocatie',
};

const DIPLOMA_TRACK_LABELS_NL: Record<string, string> = {
  DIPLOMA_A: 'Zwemdiploma A',
  DIPLOMA_B: 'Zwemdiploma B',
  DIPLOMA_C: 'Zwemdiploma C',
};

export function diplomaTrackLabelNl(diplomaTrack: string): string {
  return DIPLOMA_TRACK_LABELS_NL[diplomaTrack] ?? 'Zwemles';
}

export function venueTypeLabelNl(venueType: string): string {
  return VENUE_TYPE_LABELS_NL[venueType] ?? 'Zwembad';
}

export function scheduleNoteNl(
  trust: DataTrust,
  operatorName: string | null,
  websiteUrl: string | null
): { tone: 'VERIFIED' | 'UNVERIFIED'; textNl: string; href: string | null } {
  if (trust.level === 'VERIFIED') {
    return {
      tone: 'VERIFIED',
      textNl: `Gecontroleerd op ${formatDutchDate(trust.verifiedAt)}, bron: ${trust.sourceLabel}`,
      href: websiteUrl || null,
    };
  }
  return {
    tone: 'UNVERIFIED',
    textNl: websiteUrl
      ? `Rooster niet gecontroleerd — check de actuele tijden op de website van ${operatorName || 'het zwembad'} ↗`
      : 'Rooster niet gecontroleerd — check de tijden bij het zwembad',
    href: websiteUrl || null,
  };
}

export function priceNoteNl(websiteUrl: string | null): { textNl: string; href: string | null } {
  return {
    textNl: websiteUrl
      ? 'Indicatie, niet gecontroleerd — actuele prijzen op de website ↗'
      : 'Indicatie, niet gecontroleerd — check de prijzen bij het zwembad',
    href: websiteUrl || null,
  };
}

export function waitlistIndicationNl(minWeeks: number, maxWeeks: number): string {
  const weeks = minWeeks === maxWeeks ? `${minWeeks}` : `${minWeeks}–${maxWeeks}`;
  return `Indicatie wachttijd: ± ${weeks} weken (niet gecontroleerd)`;
}

const FREE_ACCESS_PATTERN = /onbetaal|gratis|vrij toegankelijk|vrije toegang/;
const ACCESS_RESTRICTION_PATTERN =
  /niet openbaar|alleen|allen |uitsluitend|camping|parkgasten|parkbezoekers|vakantiepark|lidmaatschap|abonnement|betaling|semi|beperkt|gesloten|sporters/;

/** Fail-closed: true only when the Zwemwater.nl fee text says free and names no restriction. */
export function isExplicitlyFreeAccess(feeText: string | null): boolean {
  const text = (feeText ?? '').toLowerCase();
  return FREE_ACCESS_PATTERN.test(text) && !ACCESS_RESTRICTION_PATTERN.test(text);
}

const NOT_PAID_ENTRY_PATTERN = /betaald\s+parkeren|parkeren\s+(?:is\s+)?betaald|(?:gratis|vrije)\s+entree/g;
const PAID_ENTRY_PATTERN = /(?<!on)betaald|betaling|entree|kaartje/;

/** True when the Zwemwater.nl fee text says entry costs money; paid parking alone does not count. */
export function isPaidEntryFeeText(feeText: string | null): boolean {
  const text = (feeText ?? '').toLowerCase().replace(NOT_PAID_ENTRY_PATTERN, '');
  return PAID_ENTRY_PATTERN.test(text);
}

const WATER_QUALITY_FALLBACK_LABELS_NL = {
  WARNING_BLAUWALG: 'Waarschuwing',
  WARNING_ZWEMMERSJEUK: 'Waarschuwing',
  NEGATIVE_SWIM_ADVICE: 'Negatief zwemadvies',
  SWIMMING_BAN: 'Zwemverbod',
};

/**
 * Banner for a Zwemwater.nl warning; null for clean water. `harvestedAt` is when our Zwemwater.nl
 * snapshot was fetched, so the copy says "meldde op". The label is Zwemwater.nl's own status: the enum alone
 * cannot tell blauwalg from other warnings. The season is the spot's own when Zwemwater.nl gives it.
 */
export function waterQualityNoticeNl(
  state: WaterQualityState,
  harvestedAt: string,
  sourceStatusNl: string | null,
  seasonTextNl: string | null
): { severity: 'WARNING' | 'CRITICAL'; textNl: string } | null {
  if (state === 'CLEAN_APPROVED') return null;
  const status = sourceStatusNl?.trim() ?? '';
  const label =
    status && status !== 'In orde'
      ? status.charAt(0).toUpperCase() + status.slice(1)
      : WATER_QUALITY_FALLBACK_LABELS_NL[state];
  const season = seasonTextNl?.trim() ? swimSeasonLabelNl(seasonTextNl) : '1 mei – 30 september';
  return {
    severity: state === 'NEGATIVE_SWIM_ADVICE' || state === 'SWIMMING_BAN' ? 'CRITICAL' : 'WARNING',
    textNl: `Zwemwater.nl meldde op ${formatDutchDate(harvestedAt)}: ${label}. Zwemwater.nl controleert het water alleen in het zwemseizoen (${season}).`,
  };
}

const WATER_QUALITY_CLASS = /\b(uitstekend|goed|aanvaardbaar|slecht)\s*$/i;
const WATER_QUALITY_CLASS_TONES: Record<string, 'GOOD' | 'NEUTRAL' | 'POOR'> = {
  uitstekend: 'GOOD',
  goed: 'GOOD',
  aanvaardbaar: 'NEUTRAL',
  slecht: 'POOR',
};

/** Colour for an EU bathing-water class ("goed" or "EU Waterkwaliteit: goed"); null for other labels. */
export function waterQualityClassTone(label: string): 'GOOD' | 'NEUTRAL' | 'POOR' | null {
  const word = label.match(WATER_QUALITY_CLASS)?.[1];
  return word ? (WATER_QUALITY_CLASS_TONES[word.toLowerCase()] ?? null) : null;
}

/** Free access per the venue's Zwemwater.nl fee text; fail-closed on missing or unreadable data. */
export function isZwemwaterFreeAccess(metadataJson: string | null | undefined): boolean {
  if (!metadataJson) return false;
  try {
    const metadata = JSON.parse(metadataJson) as { entranceFeeCode?: string | null } | null;
    return isExplicitlyFreeAccess(metadata?.entranceFeeCode ?? null);
  } catch {
    return false;
  }
}

/**
 * What a card or pin may say about access and price. "FREE" needs evidence; open water without it
 * says nothing, neither free nor paid.
 */
export function accessPriceKind(
  venueType: string,
  priceCents: number | null | undefined,
  isExplicitlyFree: boolean
): 'FREE' | 'PRICE' | 'UNKNOWN' | 'HIDDEN' {
  if (priceCents === 0 && isExplicitlyFree) return 'FREE';
  if (venueType === 'OPEN_WATER_NATURAL') return 'HIDDEN';
  return priceCents ? 'PRICE' : 'UNKNOWN';
}
