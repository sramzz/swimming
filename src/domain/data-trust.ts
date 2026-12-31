/** Trust rules and visitor copy for unsourced or aging data. Pure: no I/O. */
import type { RegularSchedulePeriod, WaterQualityState } from '../db/queries';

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

const WATER_QUALITY_FALLBACK_LABELS_NL = {
  WARNING_BLAUWALG: 'Waarschuwing',
  WARNING_ZWEMMERSJEUK: 'Waarschuwing',
  NEGATIVE_SWIM_ADVICE: 'Negatief zwemadvies',
  SWIMMING_BAN: 'Zwemverbod',
};

/**
 * Banner for a Zwemwater.nl warning; null for clean water. `harvestedAt` is when we first saw the
 * state, so the copy says "meldde op". The label is Zwemwater.nl's own status: the enum alone
 * cannot tell blauwalg from other warnings.
 */
export function waterQualityNoticeNl(
  state: WaterQualityState,
  harvestedAt: string,
  sourceStatusNl: string | null
): { severity: 'WARNING' | 'CRITICAL'; textNl: string } | null {
  if (state === 'CLEAN_APPROVED') return null;
  const status = sourceStatusNl?.trim() ?? '';
  const label =
    status && status !== 'In orde'
      ? status.charAt(0).toUpperCase() + status.slice(1)
      : WATER_QUALITY_FALLBACK_LABELS_NL[state];
  return {
    severity: state === 'NEGATIVE_SWIM_ADVICE' || state === 'SWIMMING_BAN' ? 'CRITICAL' : 'WARNING',
    textNl: `Zwemwater.nl meldde op ${formatDutchDate(harvestedAt)}: ${label}. Zwemwater.nl controleert het water alleen in het zwemseizoen (1 mei – 30 september).`,
  };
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
